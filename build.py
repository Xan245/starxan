"""Builds dist/*.streamDeckPlugin. Needs Python 3 and Node.js with npm."""
import pathlib, shutil, subprocess, zipfile
root = pathlib.Path(__file__).parent
(root / "dist").mkdir(exist_ok=True)
for plugin, name in [("exec-hangar/com.starxan.exechangar.sdPlugin", "ExecHangar"), ("hathor/com.starxan.hathor.sdPlugin", "Hathor")]:
    src = root / plugin
    subprocess.run([shutil.which("npm"), "install", "--omit=dev"], cwd=src, check=True)
    with zipfile.ZipFile(root / "dist" / f"{name}.streamDeckPlugin", "w", zipfile.ZIP_DEFLATED) as z:
        for f in src.rglob("*"):
            if f.is_file() and f.name != "package-lock.json":
                z.write(f, f.relative_to(src.parent))
    print("Built", name)
