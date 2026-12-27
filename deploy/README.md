# Production

- **App** (port 3001): Docker container `recipereaper-app-1`, defined in `deploy/docker-compose.yml`. It uses the host's PostgreSQL, `backend/data` and the root `.env`.
- **Cloudflare tunnel**: `recipereaper-tunnel.service` (systemd)

Both start at boot and restart on their own after a crash. Pending migrations run when the container starts.

```bash
./deploy/deploy.sh                          # build the committed code and replace the container
docker logs -f recipereaper-app-1           # app logs
journalctl -u recipereaper-tunnel -f        # tunnel logs
docker compose -f deploy/docker-compose.yml up -d    # apply changes in .env
```

Roll back to the version before the last deploy (does not undo migrations):

```bash
docker tag recipereaper-app:previous recipereaper-app:latest
docker compose -f deploy/docker-compose.yml up -d --no-build
```

Install or update the tunnel unit:

```bash
sudo cp deploy/systemd/recipereaper-tunnel.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now recipereaper-tunnel
```

`recipereaper.service` is the old setup without Docker. It is disabled, and only kept as a fallback: stop the container, then `sudo systemctl start recipereaper`.
