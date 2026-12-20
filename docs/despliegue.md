# Publicar cambios y actualizar Git

GitHub y el servidor se actualizan por separado. Trabaja en un clon independiente. La carpeta del servidor contiene los archivos que sirve la web en directo. Ejecuta los comandos de esa carpeta por SSH para conservar los permisos Linux.

## Preparar el cambio en el clon

Con la vista de pruebas en el puerto 8012, revisa Mapa y Evolución en móvil y escritorio. Comprueba los filtros, el orden descendente de ambos extremos y la muestra política. Actualiza las versiones de los recursos modificados en el HTML y en el código que los inyecta.

```bash
git fetch origin main
git status --short
git diff --check
python scripts/prueba_grupos.py
git add -p
# Añade también los archivos nuevos revisados con git add <ruta>
git diff --cached --check
git diff --cached --stat
git commit -m "Describe el cambio"
git merge-base --is-ancestor origin/main HEAD
git log --oneline origin/main..HEAD
git rev-parse HEAD
```

Detente si falla una comprobación, si aparecen credenciales, copias, archivos AppleDouble o cambios ajenos, o si main ha divergido. Guarda el identificador de la versión candidata.

## Ensayar en el servidor

Comprueba por SSH que el servidor está en main, limpio y en la revisión de partida. Guarda el identificador anterior. Desde el clon envía los ficheros versionados a una carpeta temporal privada fuera de la web. Sustituye el alias SSH por el de tu servidor.

```bash
ssh ubuntu 'cd ~/criminalidad_app && git status -sb && git rev-parse HEAD && df -h .'
ensayo=$(ssh ubuntu 'mktemp -d') && git archive HEAD | ssh ubuntu "tar -x -C '$ensayo'"
echo "$ensayo"
```

En la sesión SSH asigna a `ensayo` la ruta impresa. Usa el entorno del servicio. Si cambian datos, ensaya primero en una copia. Antes de escribir en producción, crea un respaldo fuera del proyecto con las credenciales de PostgreSQL del servicio mediante .pgpass o petición interactiva.

```bash
cd ~/criminalidad_app
anterior=$(git rev-parse HEAD)
raiz=$PWD
umask 077
mkdir -p ~/backups
copia=~/backups/criminalidad-$(date +%Y%m%d-%H%M%S).dump
pg_dump -Fc -h localhost -U "$PG_USER" -d "$PG_DATABASE" -f "$copia"
pg_restore -l "$copia" >/dev/null
```

Define PG_USER y PG_DATABASE según la configuración real antes de ejecutar el respaldo. Para el servidor actual la configuración está en .env en la raíz. El ensayo siguiente comparte la base del servicio. Ejecuta las dos líneas de gobiernos solo para incorporar la muestra T1 2026 o una revisión validada. Comprueba los recuentos antes de confirmar. Otras cargas siguen la [guía trimestral](../README.md#actualización-trimestral).

```bash
ln -s "$raiz/.env" "$ensayo/.env"
cd "$ensayo"
"$raiz/.venv/bin/python" scripts/gobiernos.py
"$raiz/.venv/bin/python" scripts/gobiernos.py --aplicar
"$raiz/.venv/bin/uvicorn" app.main:app --app-dir backend --host 127.0.0.1 --port 8012 &
prueba=$!
# Espera al arranque y comprueba que es el proceso recién iniciado
"$raiz/.venv/bin/python" scripts/prueba_grupos.py
curl -fsS http://127.0.0.1:8012/api/mapa/periodos
kill "$prueba"
cd "$raiz"
```

## Publicar y comprobar

Desde el clon ejecuta `git push origin HEAD:main` solo tras validar la revisión. Si la rama está protegida, integra mediante revisión. Nunca fuerces el envío. En el servidor, sustituye el valor de candidato por el SHA validado. Ejecuta el bloque en la misma sesión SSH.

```bash
candidato=SHA_VALIDADO
git fetch origin main &&
test "$(git branch --show-current)" = main &&
test -z "$(git status --porcelain)" &&
test "$(git rev-parse origin/main)" = "$candidato" &&
git merge --ff-only origin/main &&
sudo systemctl restart criminalidad
systemctl is-active criminalidad
git rev-parse HEAD
curl -fsS http://127.0.0.1:8001/api/mapa/periodos
curl -fsS https://delitos.hookponent.cc/api/mapa/periodos
curl -fsS 'https://delitos.hookponent.cc/api/grupos?nivel=municipio&tipo=Hurtos' >/dev/null
```

Si no tienes sudo, solo con el mismo usuario del servicio y tras verificar Restart=always y el PID de Uvicorn mediante systemctl show y ps, puedes enviar SIGTERM al proceso principal. Systemd lo relanza tras 10 segundos. Comprueba que cambia el PID. Verifica las versiones de los scripts en el HTML público y abre ambas vistas. Elimina solo la carpeta temporal creada para el ensayo.

## Recuperación

Si falla antes de publicar, conserva main y detén el ensayo. Si falla después, desde un clon limpio de main revisa el intervalo con `git log --oneline "$anterior"..HEAD` sustituyendo anterior por el SHA guardado. Para una serie lineal sin cambios posteriores usa `git revert --no-commit "$anterior"..HEAD`, revisa el resultado y crea un commit de reversión. Repite el despliegue. Si hay merges o cambios posteriores selecciona individualmente los commits afectados. Revertir Git no revierte PostgreSQL. Conserva el histórico y verifica el respaldo restaurándolo primero en una base separada antes de plantear cualquier recuperación de datos.
