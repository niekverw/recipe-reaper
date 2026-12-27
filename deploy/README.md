# Production services

- `recipereaper.service`: the Node app (port 3001)
- `recipereaper-tunnel.service`: the Cloudflare tunnel

Both start at boot and restart on their own after a crash. They run the existing build and never build themselves.

```bash
./deploy/deploy.sh                          # build the committed code and restart the app
journalctl -u recipereaper -f               # app logs
journalctl -u recipereaper-tunnel -f        # tunnel logs
```

Install or update the units:

```bash
sudo cp deploy/systemd/*.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now recipereaper recipereaper-tunnel
```
