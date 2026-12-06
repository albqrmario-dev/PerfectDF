"""Build and exercise the wheel in a fresh environment, outside the checkout."""
from pathlib import Path
import os
import subprocess
import sys
import tempfile
import venv

PROJECT = Path(__file__).resolve().parents[1]


def run(*args: str, cwd: Path) -> None:
    subprocess.run(args, cwd=cwd, check=True)


with tempfile.TemporaryDirectory(prefix="perfectdf-package-") as directory:
    work = Path(directory)
    run(sys.executable, "-m", "pip", "wheel", str(PROJECT), "--no-deps", "--wheel-dir", str(work), cwd=work)
    wheel = next(work.glob("perfectdf-*.whl"))
    venv.EnvBuilder(with_pip=True).create(work / "env")
    python = work / "env" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    cli = python.parent / ("perfectdf.exe" if os.name == "nt" else "perfectdf")
    run(str(python), "-m", "pip", "install", "-c", str(PROJECT / "constraints-python.txt"), f"{wheel}[dev]", cwd=work)
    run(str(cli), "--help", cwd=work)
    run(str(python), "-m", "perfectdf", "--help", cwd=work)
    run(str(python), "-c", '''
from pathlib import Path
import subprocess
import sys
import perfectdf
import pymupdf
from fastapi.testclient import TestClient
from perfectdf.web.app import app
assert not Path(perfectdf.__file__).is_relative_to(Path(sys.argv[1]))
with pymupdf.open() as doc:
    doc.new_page().insert_text((50, 50), "Teste de instalacao")
    doc.save("input.pdf")
subprocess.run([sys.argv[2], "girar", "input.pdf", "-p", "1", "-g", "90", "-o", "output.pdf"], check=True)
with pymupdf.open("output.pdf") as doc:
    assert doc[0].rotation == 90
    assert "Teste de instalacao" in doc[0].get_text()
client = TestClient(app)
assert client.get("/api/ping").json()["status"] == "ok"
assert client.get("/", follow_redirects=False).headers["location"] == "/docs"
assert "GNU AFFERO" in client.get("/LICENSE").text
with open("input.pdf", "rb") as file:
    result = client.post("/api/paginas/girar", files={"arquivo": ("relatório-📄.pdf", file, "application/pdf")})
assert result.status_code == 200, result.text
print("Wheel validado: import, CLI, PDF e API fora do repositório.")
''', str(PROJECT), str(cli), cwd=work)
