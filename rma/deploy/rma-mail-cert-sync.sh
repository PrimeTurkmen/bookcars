#!/bin/sh
# Copy Caddy's renewed mail.rma.network certificate into the mail container
# (docker-mailserver, SSL_TYPE=manual) and reload Postfix/Dovecot when it changed.
# Without this the mail certificate silently expires: Caddy renews only its own copy.
set -eu
SRC=$(ls -d /var/lib/caddy/.local/share/caddy/certificates/*/mail.rma.network | head -1)
DST=/opt/rma-crm/mail/config/ssl
cmp -s "$SRC/mail.rma.network.crt" "$DST/mail.rma.network-fullchain.pem" && cmp -s "$SRC/mail.rma.network.key" "$DST/mail.rma.network-key.pem" && exit 0
install -m 644 "$SRC/mail.rma.network.crt" "$DST/mail.rma.network-fullchain.pem"
install -m 600 "$SRC/mail.rma.network.key" "$DST/mail.rma.network-key.pem"
# The container's change watcher copies the files into /etc/dms/tls a few
# seconds later; reload only after that, or the services keep the old one.
i=0
until docker exec rma-mail cmp -s /etc/dms/tls/cert /tmp/docker-mailserver/ssl/mail.rma.network-fullchain.pem || [ $i -ge 24 ]; do
  sleep 5; i=$((i + 1))
done
docker exec rma-mail sh -c 'postfix reload && doveadm reload'
echo "mail certificate updated: $(openssl x509 -enddate -noout -in "$DST/mail.rma.network-fullchain.pem")"
