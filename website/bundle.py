"""Package the four desktop downloads and the static Pages directory.

The native distribution archives are read only. No binary is run or extracted
to disk. Only the allowlisted archives can be linked on the public site.
"""
from gzip import GzipFile
from hashlib import sha256
import json
from pathlib import Path
import sys
import tarfile
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
ARCHIVES = (
    "Patch-IO-macOS.zip", "Patch-IO-Windows-x64.zip",
    "Patch-IO-Linux-x64.tar.gz", "Patch-IO-Linux-arm64.tar.gz",
)


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def inventory(path, public=False):
    entries = []
    with tarfile.open(path, "r:gz") as tar:
        for item in tar:
            if public and (item.uid or item.gid or item.uname or item.gname or item.pax_headers):
                raise ValueError(f"Unexpected archive owner or extended header in {path}")
            data = sha256(tar.extractfile(item).read()).hexdigest() if item.isfile() else None
            entries.append((item.name, item.type, item.mode, item.size, data))
    return entries


def public_linux(source, target):
    # Keep contents, names and permissions. Omit the build user's account name
    # from the tar headers and the local filename from the gzip header.
    with tarfile.open(source, "r:gz") as original, target.open("wb") as output, \
            GzipFile(filename="", fileobj=output, mode="wb", mtime=0) as stream, \
            tarfile.open(fileobj=stream, mode="w", format=tarfile.USTAR_FORMAT) as tar:
        for item in original:
            if not (item.isfile() or item.isdir()) or ".." in Path(item.name).parts \
                    or Path(item.name).parts[:1] != ("Patch-IO",):
                raise ValueError(f"Unsupported package entry {item.name}")
            info = tarfile.TarInfo(item.name)
            info.type, info.size, info.mode = item.type, item.size, item.mode
            info.mtime = int(item.mtime)
            tar.addfile(info, original.extractfile(item) if item.isfile() else None)
    if inventory(source) != inventory(target, public=True):
        raise ValueError(f"Linux archive data changed for {source}")


def prepare(dist, target):
    sums = {}
    for line in (dist / "SHA256SUMS.txt").read_text(encoding="utf-8").splitlines():
        if line:
            checksum, name = line.split(maxsplit=1)
            sums[name] = checksum
    for name in ARCHIVES:
        if digest(dist / name) != sums.get(name):
            raise ValueError(f"SHA-256 mismatch for {name}")
    metadata = []
    target.mkdir()
    for name in ARCHIVES:
        source, published = dist / name, target / name
        if name.endswith(".tar.gz"):
            public_linux(source, published)
        else:
            published.write_bytes(source.read_bytes())
            if digest(published) != sums[name]:
                raise ValueError(f"ZIP data changed for {name}")
        metadata.append(dict(name=name, sha=digest(published), size=published.stat().st_size))
    (target / "SHA256SUMS.txt").write_text(
        "".join(f"{item['sha']}  {item['name']}\n" for item in metadata), encoding="utf-8")
    return metadata


def bundle():
    public = ROOT / "build-pages"
    if not (public / "index.html").is_file() or not (public / ".nojekyll").is_file():
        raise ValueError("Build the website before creating an archive.")
    archive_name = "Patch-IO-pages.zip" if (public / "downloads").exists() else "Patch-IO-guide-only.zip"
    archive = ROOT / "output" / archive_name
    archive.parent.mkdir(exist_ok=True)
    with ZipFile(archive, "w") as dest:
        for path in sorted(public.rglob("*")):
            if path.is_symlink() or path.name == ".DS_Store":
                raise ValueError(f"Unexpected file {path}")
            if path.is_file():
                entry = ZipInfo(path.relative_to(public).as_posix())
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                method = ZIP_STORED if path.suffix in (".png", ".zip", ".gz") else ZIP_DEFLATED
                dest.writestr(entry, path.read_bytes(), method)
    with ZipFile(archive) as result:
        if result.testzip() is not None:
            raise ValueError("CRC error in Pages ZIP")
        for name in result.namelist():
            if result.read(name) != (public / name).read_bytes():
                raise ValueError(f"Unexpected content in {name}")
    print(f"{archive}   {archive.stat().st_size / 1000000:.2f} MB")


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "prepare":
        print(json.dumps(prepare(ROOT / "dist", Path(sys.argv[2]) / "downloads")))
    elif len(sys.argv) == 1:
        bundle()
    else:
        raise SystemExit("Usage: python3 website/bundle.py [prepare DIR]")
