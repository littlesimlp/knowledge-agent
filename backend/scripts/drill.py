r"""M5-1b / M5-3: 一键备份 + 恢复演练。

在 backend/ 目录下运行（默认开发环境）：
    uv run python scripts/drill.py
    uv run python scripts/drill.py --keep-restore

生产环境：
    uv run python scripts/drill.py `
        --compose-file ..\docker-compose.prod.yml `
        --uploads-dir ..\backend\data-prod\uploads `
        --label prod

流程：pg_dump -> 打包 uploads -> 恢复到 knowledge_restore -> 校验行数与 SHA256。
只创建/删除 knowledge_restore，不修改源库；失败返回非零退出码。
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import tarfile
import time
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_COMPOSE = REPO_ROOT / "docker-compose.yml"
DEFAULT_UPLOADS = REPO_ROOT / "backend" / "data" / "uploads"
BACKUPS_DIR = REPO_ROOT / "backups"

DB_SERVICE = "db"
DB_USER = "knowledge"
DB_NAME = "knowledge"
RESTORE_DB = "knowledge_restore"
CONTAINER_DUMP = "/tmp/drill-knowledge.dump"

COUNT_SQL = (
    "select (select count(*) from knowledge_entries) || ',' || "
    "(select count(*) from knowledge_sources) || ',' || "
    "(select count(*) from knowledge_entry_sources);"
)


@dataclass(frozen=True)
class DrillConfig:
    compose_file: Path
    uploads_dir: Path
    backup_root: Path
    label: str


def compose(config: DrillConfig, *args: str) -> list[str]:
    return ["docker", "compose", "-f", str(config.compose_file), *args]


def run(args: list[str]) -> None:
    print("+", " ".join(args))
    subprocess.run(args, cwd=REPO_ROOT, check=True)


def psql(config: DrillConfig, db: str, sql: str) -> str:
    result = subprocess.run(
        compose(
            config,
            "exec", "-T", DB_SERVICE,
            "psql", "-U", DB_USER, "-d", db, "-Atc", sql,
        ),
        cwd=REPO_ROOT,
        check=True,
        capture_output=True,
        text=True,
    )
    return result.stdout.strip()


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def tree_manifest(root: Path) -> dict[str, str]:
    """返回 {相对路径: sha256}；目录不存在时返回空字典。"""
    if not root.exists():
        return {}
    return {
        path.relative_to(root).as_posix(): sha256(path)
        for path in sorted(root.rglob("*"))
        if path.is_file()
    }


def pack_uploads(config: DrillConfig, target: Path) -> None:
    with tarfile.open(target, "w:gz") as archive:
        archive.add(config.uploads_dir, arcname="uploads")


def unpack_uploads(archive: Path, destination: Path) -> None:
    destination.mkdir(parents=True, exist_ok=True)
    with tarfile.open(archive, "r:gz") as tar:
        tar.extractall(destination, filter="data")


def human_size(size: int) -> str:
    if size < 1024 * 1024:
        return f"{size / 1024:.1f} KB"
    return f"{size / 1024 / 1024:.2f} MB"


def dump_database(config: DrillConfig, target: Path) -> None:
    run(
        compose(
            config,
            "exec", "-T", DB_SERVICE,
            "pg_dump", "-U", DB_USER, "-d", DB_NAME, "-Fc", "-f", CONTAINER_DUMP,
        )
    )
    run(compose(config, "cp", f"{DB_SERVICE}:{CONTAINER_DUMP}", str(target)))


def restore_database(config: DrillConfig, dump: Path) -> None:
    psql(config, DB_NAME, f"drop database if exists {RESTORE_DB} with (force);")
    psql(config, DB_NAME, f"create database {RESTORE_DB};")
    run(compose(config, "cp", str(dump), f"{DB_SERVICE}:{CONTAINER_DUMP}"))
    run(
        compose(
            config,
            "exec", "-T", DB_SERVICE,
            "pg_restore", "-U", DB_USER, "-d", RESTORE_DB,
            "--no-owner", "--exit-on-error", CONTAINER_DUMP,
        )
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="备份 + 恢复演练")
    parser.add_argument(
        "--compose-file",
        default=None,
        help="compose 文件，默认 docker-compose.yml（开发）",
    )
    parser.add_argument(
        "--uploads-dir",
        default=None,
        help="上传目录，默认 backend/data/uploads（开发）",
    )
    parser.add_argument(
        "--label",
        default="dev",
        help="备份分类名，落在 backups/<label>/ 下（默认 dev）",
    )
    parser.add_argument(
        "--keep-restore",
        action="store_true",
        help="演练成功后也保留 knowledge_restore 库",
    )
    args = parser.parse_args()

    label = args.label.strip() or "dev"
    if "/" in label or "\\" in label:
        print(f"invalid label: {label}")
        return 1

    compose_file = (
        Path(args.compose_file).resolve() if args.compose_file else DEFAULT_COMPOSE
    )
    uploads_dir = (
        Path(args.uploads_dir).resolve() if args.uploads_dir else DEFAULT_UPLOADS
    )
    config = DrillConfig(
        compose_file=compose_file,
        uploads_dir=uploads_dir,
        backup_root=BACKUPS_DIR,
        label=label,
    )

    if not config.compose_file.exists():
        print(f"compose file not found: {config.compose_file}")
        return 1
    if not config.uploads_dir.exists():
        print(f"uploads dir not found: {config.uploads_dir}")
        return 1

    timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    backup_dir = config.backup_root / config.label / timestamp
    backup_dir.mkdir(parents=True, exist_ok=False)
    dump_path = backup_dir / "knowledge.dump"
    uploads_tar = backup_dir / "uploads.tar.gz"
    restore_dir = backup_dir / "restore-data"

    keep = args.keep_restore
    failures: list[str] = []
    source_counts = ""
    restore_counts = ""
    source_manifest: dict[str, str] = {}
    restored_manifest: dict[str, str] = {}
    backup_seconds = 0.0
    restore_seconds = 0.0

    try:
        started = time.perf_counter()
        dump_database(config, dump_path)
        pack_uploads(config, uploads_tar)
        source_manifest = tree_manifest(config.uploads_dir)
        (backup_dir / "uploads-sha256.json").write_text(
            json.dumps(source_manifest, ensure_ascii=False, indent=2, sort_keys=True),
            encoding="utf-8",
        )
        backup_seconds = time.perf_counter() - started

        started = time.perf_counter()
        restore_database(config, dump_path)
        unpack_uploads(uploads_tar, restore_dir)
        restore_seconds = time.perf_counter() - started

        source_counts = psql(config, DB_NAME, COUNT_SQL)
        restore_counts = psql(config, RESTORE_DB, COUNT_SQL)
        if source_counts != restore_counts:
            failures.append(
                f"row counts differ: source={source_counts} restore={restore_counts}"
            )

        restored_manifest = tree_manifest(restore_dir / "uploads")
        if source_manifest != restored_manifest:
            missing = sorted(set(source_manifest) - set(restored_manifest))
            extra = sorted(set(restored_manifest) - set(source_manifest))
            changed = sorted(
                name
                for name in set(source_manifest) & set(restored_manifest)
                if source_manifest[name] != restored_manifest[name]
            )
            failures.append(
                f"upload files differ: missing={missing} extra={extra} changed={changed}"
            )
    except Exception as exc:
        failures.append(f"{type(exc).__name__}: {exc}")
        keep = True
    finally:
        subprocess.run(
            compose(config, "exec", "-T", DB_SERVICE, "rm", "-f", CONTAINER_DUMP),
            cwd=REPO_ROOT,
            check=False,
            capture_output=True,
            text=True,
        )
        if not keep:
            subprocess.run(
                compose(
                    config,
                    "exec", "-T", DB_SERVICE,
                    "psql", "-U", DB_USER, "-d", DB_NAME,
                    "-c", f"drop database if exists {RESTORE_DB} with (force);",
                ),
                cwd=REPO_ROOT,
                check=False,
                capture_output=True,
                text=True,
            )

    dump_size = dump_path.stat().st_size if dump_path.exists() else 0
    tar_size = uploads_tar.stat().st_size if uploads_tar.exists() else 0
    print()
    print(
        f"[{config.label}] backup : {backup_dir}  "
        f"dump={human_size(dump_size)} uploads={human_size(tar_size)} "
        f"in {backup_seconds:.1f}s"
    )
    print(f"restore: {restore_seconds:.1f}s  dir={restore_dir}")
    print(f"counts : {source_counts} vs {restore_counts}")
    print(f"files  : {len(source_manifest)} vs {len(restored_manifest)} (sha256)")

    if failures:
        print("result : FAIL")
        for failure in failures:
            print(f"  - {failure}")
        if keep:
            print("restore db kept for debugging")
        return 1

    print("result : PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())