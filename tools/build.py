"""Pack an add-on folder into dist/<name>-<version>.xpi (runs on Windows and Linux)."""
import json
import pathlib
import sys
import zipfile

root = pathlib.Path(__file__).resolve().parent.parent
source = root / (sys.argv[1] if len(sys.argv) > 1 else "account-styles")
version = json.loads((source / "manifest.json").read_text("utf-8"))["version"]
target = root / "dist" / f"{source.name}-{version}.xpi"
target.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as xpi:
    xpi.write(root / "LICENSE", "LICENSE")
    for file in sorted(p for p in source.rglob("*") if p.is_file() and p.suffix != ".md"):
        xpi.write(file, file.relative_to(source).as_posix())
print(target)
