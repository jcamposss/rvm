# Implantação

Para colocar o sistema no ar com dados reais. Há dois caminhos: **com Docker** ou **sem Docker**. Nos dois, um proxy na frente cuida do HTTPS.

**O que foi testado (23/12/2026, Linux):** caminho sem Docker com Node 22 e PostgreSQL 16, Caddy 2.6 e nginx 1.24 com certificado de teste, backup e restauração do banco e dos anexos, importação. **O que não foi:** a imagem Docker nunca foi construída nem executada neste ambiente (só a sintaxe do `docker-compose.yml` foi validada), nem o serviço systemd. Faça um ensaio completo antes de usar com dados reais.

## Antes de começar

- Servidor Linux com 2 GB de memória ou mais só para o sistema, e disco cifrado
- Um domínio apontando para ele, ex.: `sistema.suaempresa.com.br`
- Portas 80 e 443 abertas. **A 3333 e a do banco (5432) ficam fechadas para a internet**
- Aviso de privacidade, prazos de guarda e responsável pelos dados definidos ([jurídico](03-juridico.md))

## Variáveis (arquivo `.env` na raiz)

Copie `.env.example` para `.env` e preencha.

| Variável | Docker | Sem Docker | Para quê |
|---|---|---|---|
| `APP_URL` | obrigatória | obrigatória | Endereço público exato, com `https://` e sem barra no fim |
| `POSTGRES_PASSWORD` | obrigatória | não usa | Senha do banco. Só letras e números, longa |
| `DATABASE_URL` | automática | obrigatória | `postgres://usuario:senha@servidor:5432/banco` |
| `NODE_ENV` | automática | `production` | Liga cookie seguro e proxy. Sem isso, o sistema roda em modo de teste |
| `DATA_DIR` | automática (`/dados`) | recomendada | Pasta dos anexos. Fora da pasta do código |
| `PORT` | automática | opcional | Padrão 3333 |
| `ADMIN_EMAIL`, `ADMIN_SENHA_INICIAL` | primeira subida | primeira subida | Cria o primeiro administrador |

Proteja o arquivo: `chmod 600 .env`.

## Caminho A: com Docker (não testado aqui)

`.env`:

```
POSTGRES_PASSWORD=troque-por-letras-e-numeros
APP_URL=https://sistema.suaempresa.com.br
ADMIN_EMAIL=voce@suaempresa.com.br
ADMIN_SENHA_INICIAL=uma-senha-provisoria
```

```
docker compose config -q
docker compose up -d --build
docker compose logs -f app
```

O primeiro comando só confere a configuração. O sistema responde em `127.0.0.1:3333`. Siga para [HTTPS](#https).

## Caminho B: sem Docker

1. Instale Node.js 22.12 ou mais novo e PostgreSQL 16.
2. Crie o usuário e o banco, como administrador do PostgreSQL (`sudo -u postgres psql`):

```sql
create role rrvm login password 'SENHA';
create database rrvm owner rrvm;
```

3. Coloque o código em `/opt/rrvm` e gere a versão final:

```
npm ci
npm run build
```

4. Crie o `.env`:

```
NODE_ENV=production
PORT=3333
DATABASE_URL=postgres://rrvm:SENHA@127.0.0.1:5432/rrvm
DATA_DIR=/var/lib/rrvm
APP_URL=https://sistema.suaempresa.com.br
ADMIN_EMAIL=voce@suaempresa.com.br
ADMIN_SENHA_INICIAL=uma-senha-provisoria
```

5. Suba e confira. As tabelas são criadas sozinhas:

```
npm start
curl http://127.0.0.1:3333/api/saude
```

Deve responder `"ok":true,"banco":"postgres"`. Se aparecer `pglite`, o `.env` não foi lido.

6. Para ligar junto com o servidor, crie um usuário `rrvm` dono de `/var/lib/rrvm` e o arquivo `/etc/systemd/system/rrvm.service` (ajuste o caminho do Node com `which node`):

```ini
[Unit]
Description=Sistema RRVM
After=network.target postgresql.service

[Service]
User=rrvm
WorkingDirectory=/opt/rrvm
ExecStart=/usr/bin/node --env-file=.env apps/api/dist/server.js
Restart=always

[Install]
WantedBy=multi-user.target
```

Depois, `sudo systemctl enable --now rrvm`.

## HTTPS

Sem HTTPS ninguém entra, e o celular não funciona sem internet. O mais simples é o [Caddy](https://caddyserver.com), que obtém o certificado sozinho. `Caddyfile`:

```
sistema.suaempresa.com.br {
  reverse_proxy 127.0.0.1:3333
}
```

Com nginx, dentro do `server` que já tem o certificado:

```nginx
client_max_body_size 110m;
location / {
  proxy_pass http://127.0.0.1:3333;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_read_timeout 300s;
}
```

**O `X-Forwarded-For` é indispensável** (o Caddy já envia). Sem ele, todos parecem vir do mesmo endereço, e 100 erros de senha em 15 minutos bloqueiam a empresa inteira. O sistema confia em **um** proxy só: com outro na frente (ex.: Cloudflare), o endereço registrado será o dele, e é preciso configurar o seu proxy para repassar o do visitante.

## Primeiro administrador

1. Entre com `ADMIN_EMAIL` e a senha provisória. O sistema pede uma nova.
2. **Apague `ADMIN_SENHA_INICIAL` do `.env`** e reinicie.
3. Em **Configuração**, preencha a empresa e a numeração. Em **Usuários**, crie as pessoas.

As duas variáveis só valem com o banco sem usuários. Para criar outro administrador ou recuperar o acesso (a senha é pedida na tela):

```
node --env-file=.env apps/api/dist/criar-admin.js pessoa@suaempresa.com.br "Nome"
docker compose exec app node apps/api/dist/criar-admin.js pessoa@suaempresa.com.br "Nome"
```

Nunca rode `db:seed` no banco real.

## Backup

São **duas partes**: o banco e a pasta de anexos (fotos, PDFs, comprovantes). Uma sem a outra não serve. Copie o banco **primeiro**: assim todo anexo citado nele já está no disco.

Sem Docker, um `backup.sh` diário:

```bash
#!/bin/bash
set -euo pipefail
source /opt/rrvm/.env
DESTINO=/var/backups/rrvm/$(date +%F)
mkdir -p "$DESTINO"
pg_dump --format=custom --file="$DESTINO/banco.dump" "$DATABASE_URL"
tar -czf "$DESTINO/anexos.tar.gz" -C "$DATA_DIR" anexos
```

A pasta `anexos` nasce com o primeiro arquivo enviado; antes disso, o `tar` falha. Para agendar às 2h, `crontab -e`: `0 2 * * * /opt/rrvm/backup.sh`.

Com Docker (não testado):

```
docker compose exec banco pg_dump -U rrvm -d rrvm --format=custom --file=/tmp/banco.dump
docker compose cp banco:/tmp/banco.dump ./banco.dump
docker compose exec app tar -czf /tmp/anexos.tar.gz -C /dados anexos
docker compose cp app:/tmp/anexos.tar.gz ./anexos.tar.gz
```

Guarde uma cópia **cifrada e fora do servidor**: ela contém dados pessoais.

## Restauração

Treine uma vez antes de precisar. Restaure sempre em banco e pasta **novos**, sem tocar nos atuais.

```bash
sudo -u postgres createdb --owner=rrvm rrvm_restaurado
pg_restore --no-owner --exit-on-error --dbname="postgres://rrvm:SENHA@127.0.0.1:5432/rrvm_restaurado" banco.dump
mkdir -p /var/lib/rrvm-restaurado
tar -xzf anexos.tar.gz -C /var/lib/rrvm-restaurado
```

Aponte `DATABASE_URL` e `DATA_DIR` do `.env` para os novos, reinicie e confira: entre, abra uma OS e **baixe um PDF e uma foto**. Só apague os antigos depois.

Para conferir todos os anexos de uma vez (sem saída = tudo certo):

```bash
psql "$DATABASE_URL" -Atc "select sha256 || '  ' || caminho from anexos where removido_em is null" > /tmp/anexos.sha256
cd "$DATA_DIR/anexos" && sha256sum -c --quiet /tmp/anexos.sha256
```

Com Docker (não testado). **Apaga o banco atual**; faça antes um backup dele:

```
docker compose cp ./banco.dump banco:/tmp/banco.dump
docker compose cp ./anexos.tar.gz app:/tmp/anexos.tar.gz
docker compose exec app tar -xzf /tmp/anexos.tar.gz -C /dados
docker compose stop app
docker compose exec banco dropdb -U rrvm rrvm
docker compose exec banco createdb -U rrvm rrvm
docker compose exec banco pg_restore -U rrvm -d rrvm --no-owner --exit-on-error /tmp/banco.dump
docker compose start app
```

## Atualização

1. Faça um backup.
2. Traga o código novo.
3. Sem Docker: `npm ci`, `npm run build` e `sudo systemctl restart rrvm`. Com Docker: `docker compose up -d --build`.
4. Confira `/api/saude` e entre no sistema.

As mudanças no banco são aplicadas ao subir. Não há comando para voltar atrás: se der errado, use o código anterior **com o backup**. Não troque a versão do PostgreSQL no `docker-compose.yml` sem fazer backup e restaurar.

Uma vez por mês, rode `npm audit --omit=dev` e atualize Node, PostgreSQL e proxy.

## Importar os Mapas de Execução

Faça **um backup antes** e **simule primeiro**. O mais fácil é pela tela, em **Importar planilhas**: ela mostra os nomes parecidos para você decidir um a um ([manual](manual-usuario.md#administração)).

Pelo terminal, salve os `.xlsx` em uma pasta. O nome de cada um deve conter Comercial, Planejamento, Suporte ou Controladoria. Use o caminho **completo** da pasta:

```
node --env-file=.env apps/api/dist/importar.js --ano 2026 --pasta /caminho/dos/mapas --detalhes
```

Isso só simula. Leia os avisos e corrija as planilhas se precisar. Para gravar:

```
node --env-file=.env apps/api/dist/importar.js --ano 2026 --pasta /caminho/dos/mapas --confirmar --unificar nenhuma
```

`nenhuma` mantém separados os nomes parecidos; `todas` aceita as sugestões sem perguntar. Repetir não duplica. Depois, apague as cópias das planilhas do servidor.

Regras da importação: [06-dados](06-dados.md).

## Lista final

- [ ] Entrar pelo endereço `https://` no computador e no celular
- [ ] `ADMIN_SENHA_INICIAL` fora do `.env`
- [ ] Porta 3333 e banco inacessíveis de fora
- [ ] Backup automático rodando **e restauração testada**
- [ ] Perfis revistos: Admin, Planejamento e Suporte abrem documento sensível
- [ ] Demais itens da [segurança](08-seguranca.md#lista-para-produção)
