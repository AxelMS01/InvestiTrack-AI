"""Create the local Compose .env once with unique random credentials."""

import argparse
import os
from pathlib import Path
from secrets import token_urlsafe

root = Path(__file__).resolve().parent.parent
template = (root / ".env.example").read_text(encoding="utf-8")
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--output", default=".env", help="Nombre .env o .env.<entorno> dentro del repositorio")
args = parser.parse_args()
if Path(args.output).name != args.output or not (args.output == ".env" or args.output.startswith(".env.")):
    parser.error("Elige un archivo .env o .env.<entorno> dentro del repositorio.")
try:
    with open(root / args.output, "x", encoding="utf-8",
              opener=lambda path, flags: os.open(path, flags, 0o600)) as output:
        for line in template.splitlines():
            if line.endswith("=GENERATE_LOCALLY"):
                name = line.split("=", 1)[0]
                line = name + "=" + ("" if name == "GEMINI_API_KEY" else token_urlsafe(32))
            output.write(line + "\n")
except FileExistsError:
    path = root / args.output
    lines = path.read_text(encoding="utf-8").splitlines()
    existing = {line.split("=", 1)[0].strip() for line in lines if "=" in line and not line.lstrip().startswith("#")}
    additions = {
        "KEYCLOAK_ADMIN_CLIENT_SECRET": token_urlsafe(32),
        "AI_DB_PASSWORD": token_urlsafe(32),
        "AI_CLIENT_SECRET": token_urlsafe(32),
        "GEMINI_API_KEY": "",
        "GEMINI_MODEL": "gemini-3.5-flash-lite",
    }
    missing = {name: value for name, value in additions.items() if name not in existing}
    if missing:
        with path.open("a", encoding="utf-8") as output:
            if lines and not path.read_bytes().endswith(b"\n"):
                output.write("\n")
            for name, value in missing.items():
                output.write(name + "=" + value + "\n")
        print("Se agregaron las variables faltantes; se conservaron los valores existentes.")
    else:
        print("Se conserva el archivo de entorno existente.")
else:
    print(f"Se creó {args.output} con credenciales locales independientes.")
