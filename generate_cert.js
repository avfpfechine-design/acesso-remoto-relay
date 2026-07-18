/**
 * Gera um certificado autoassinado (self-signed) para uso em desenvolvimento
 * e testes na rede local. NÃO use este certificado em produção/internet —
 * para isso, use um certificado real (ex: Let's Encrypt). Veja o README.
 */
const selfsigned = require('selfsigned');
const fs = require('fs');
const path = require('path');

const certsDir = path.join(__dirname, 'certs');
if (!fs.existsSync(certsDir)) {
  fs.mkdirSync(certsDir);
}

const attrs = [{ name: 'commonName', value: 'localhost' }];
const pems = selfsigned.generate(attrs, {
  days: 825,
  keySize: 2048,
  extensions: [
    {
      name: 'subjectAltName',
      altNames: [
        { type: 2, value: 'localhost' },   // DNS
        { type: 7, ip: '127.0.0.1' },       // IP
      ],
    },
  ],
});

fs.writeFileSync(path.join(certsDir, 'cert.pem'), pems.cert);
fs.writeFileSync(path.join(certsDir, 'key.pem'), pems.private);

console.log('Certificado gerado em server/certs/cert.pem e server/certs/key.pem');
console.log('Válido para: localhost e 127.0.0.1');
