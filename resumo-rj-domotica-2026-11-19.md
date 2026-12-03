# RJ Domótica — Resumo de tudo que está salvo (19/11/2026)

Este arquivo junta os dois documentos do projeto (WhatsApp/Meta e migração do Traccar) mais o que aconteceu depois deles. Serve para retomar o trabalho em outra conversa, por exemplo a nova sessão aberta pelo app do Mac mini.

## 0. Estado atual e próximos passos

### O que está pronto
- Meta app "RJ Domótica", número +55 21 99783-8067 registrado por coexistência, `WHATSAPP_PHONE_ID` e `WHATSAPP_TOKEN` salvos no Supabase.
- 5 modelos de mensagem enviados à Meta (todos "Em análise" às 11:40 de 19/11).
- Cartão cadastrado na cobrança da Meta (Mastercard final 0250).
- Usuário do sistema `rj-api` criado, com a conta do WhatsApp e o app atribuídos.
- Verificação da empresa enviada (em análise, ~2 dias úteis), em nome de Rafael da Silva Dias (pessoa física).
- Conta de anúncios nova **RJDOMOTICA_ANÚNCIOS** (ID 1455571806690605) criada no portfólio rjdomotica, sem forma de pagamento (o Pix/cartão só é necessário ao veicular o primeiro anúncio). A conta de anúncios pessoal antiga (336645140592510) não pôde ser movida porque nunca teve pagamento; não é necessária.

### Pendências, em ordem
1. Conferir se os 5 modelos saíram de "Em análise" (Gerenciador do WhatsApp → Modelos). Se algum for rejeitado, ajustar o texto e reenviar com o mesmo nome e as mesmas variáveis.
2. **Teste de envio** para o WhatsApp do Rafael (21 99706-2446): no `/admin/`, criar cliente de teste com esse número, gerar cobrança e usar "reenviar"; conferir o log de mensagens (status "enviado" ou o erro da Meta). Autorização para o teste já dada pelo Rafael.
3. Acompanhar a verificação da empresa.
4. Webhook do WhatsApp: não configurado (opcional).
5. Acesso ao terminal do Mac mini: a conversa antiga está presa a uma entrada antiga do dispositivo ("rafael-Macmini" de 12/11). Para ter terminal, abrir uma **conversa nova no projeto pelo app Claude desktop do Mac mini** e usar **+ → Adicionar pasta**.
6. Itens do backlog do Traccar/VPS (seção 2 abaixo): teste de sincronização, nobreak, BIOS com auto-ligar, J16 + chip, migrar o Traccar para o VPS antes de 04/01/2027.

### Observações
- Nunca colar tokens, senhas ou o `traccar.xml` em chat ou repositório.
- O token permanente do `rj-api` foi gerado e salvo pelo próprio Rafael, sem passar por mim.

---

## 1. WhatsApp Cloud API (Meta) — RJ Domótica

Automação das mensagens de cobrança do rastreador (backend: Supabase, Edge Function `api`).

### Contas e IDs (não são segredos)
- App Meta: **RJ Domótica** (ID 1594866905733791)
- Portfólio empresarial: **rjdomotica** (business_id 806077502124032)
- Número de produção: +55 21 99783-8067, registrado por **coexistência** (continua funcionando no app WhatsApp Business)
- Phone Number ID (produção): 938478999339914
- WABA de produção (conta de mensagens): 676253188869076 (aparece como "unknown" na lista de ativos)
- Número de teste da Meta (+1 555 188 3156, Phone ID 1436687469531703, WABA 1459575582355467): só para testes, não usar em produção
- Usuário do sistema: **rj-api** (ID 61596765208631), função Employee, com acesso total à conta do WhatsApp e ao app
- Conta de anúncios: RJDOMOTICA_ANÚNCIOS (ID 1455571806690605), sem pagamento cadastrado

### Segredos no Supabase (Edge Functions → Secrets)
- `WHATSAPP_PHONE_ID` = 938478999339914 (salvo)
- `WHATSAPP_TOKEN` = token permanente do usuário rj-api, validade "Nunca" (salvo pelo Rafael)
- Nunca usar o token temporário de 24h do painel de desenvolvedores.

### Modelos de mensagem (categoria Utilidade, pt_BR)
Cadastrados em Gerenciador do WhatsApp → Modelos. Mapeamento em `configuracoes.whatsapp_templates`; o código envia só parâmetros do corpo, na ordem abaixo.

| Modelo | Uso | Parâmetros (ordem) |
|---|---|---|
| rj_cobranca | cobrança mensal | nome, mês, valor, vencimento, link |
| rj_lembrete | lembrete antes do vencimento | nome, valor, vencimento, link |
| rj_vencida | cobrança em atraso | nome, valor, vencimento, data limite, link |
| rj_bloqueio | aviso de bloqueio | nome, link |
| rj_pagamento | confirmação de pagamento | nome, mês, valor |

Textos cadastrados:
- rj_cobranca: "Olá, {{1}}! Sua mensalidade de {{2}} do rastreamento RJ Domótica, no valor de R$ {{3}}, vence em {{4}}. Para pagar por Pix, boleto ou cartão, acesse o link: {{5}} Em caso de dúvidas, responda esta mensagem. Equipe RJ Domótica."
- rj_lembrete: "Olá, {{1}}! Lembrete: sua mensalidade do rastreamento RJ Domótica, no valor de R$ {{2}}, vence em {{3}}. Para pagar, acesse o link: {{4}} Se já pagou, desconsidere esta mensagem. Equipe RJ Domótica."
- rj_vencida: "Olá, {{1}}. Identificamos que a mensalidade de R$ {{2}}, com vencimento em {{3}}, ainda está em aberto. Para evitar o bloqueio do rastreamento, regularize até {{4}} pelo link: {{5}} Se já pagou, desconsidere esta mensagem. Equipe RJ Domótica."
- rj_bloqueio: "Olá, {{1}}. Por falta de pagamento, o rastreamento do seu veículo na RJ Domótica foi bloqueado temporariamente. Para regularizar e liberar o acesso, pague pelo link: {{2}} Em caso de dúvidas, responda esta mensagem. Equipe RJ Domótica."
- rj_pagamento: "Olá, {{1}}! Recebemos o pagamento da sua mensalidade de {{2}}, no valor de R$ {{3}}. Obrigado por manter seu rastreamento em dia. Equipe RJ Domótica."

Observações do editor da Meta: não usar variável no início ou fim do texto; inserir variáveis pelo botão "Adicionar variável" (digitar `{{1}}` duplica chaves); o editor retira o espaço antes da variável; acentos digitados podem aparecer atrasados.

### Cobrança e verificação
- Forma de pagamento: cartão Mastercard final 0250 (cobrança e pagamentos da Meta). Dados de cobrança em nome de pessoa física.
- Verificação da empresa: enviada em 19/11/2026, em análise (~2 dias úteis), em nome de pessoa física. Serve para aumentar o limite de envios; os modelos funcionam sem ela.
- Política de não discriminação aceita (necessária para criar o usuário do sistema).

### Caminhos úteis no navegador
- Modelos: business.facebook.com/latest/whatsapp_manager/message_templates?business_id=806077502124032&asset_id=676253188869076
- Usuários do sistema: business.facebook.com/latest/settings/system_users?business_id=806077502124032
- Cobrança e pagamentos: Meta Business Suite → Cobrança e pagamentos

---

## 2. Migração do Traccar: Mac mini → VPS

Objetivo: tirar o servidor de rastreamento de casa (energia, internet, IP) e colocá-lo em um servidor na nuvem com IP fixo, **sem mexer no rastreador J16, no app nem nos segredos do Supabase**.

Por que isso funciona sem reconfigurar nada:
- O J16 aponta para `rastreio.rjdomotica.com:5023` → basta trocar o DNS.
- O app e o Supabase falam com `https://traccar.rjdomotica.com` (túnel Cloudflare) → o mesmo túnel passa a rodar no VPS.

Meta: fazer antes da estreia (04/01/2027), com poucos clientes e de madrugada. Janela de parada esperada: 10 a 20 minutos.

### 2.0 Enquanto ainda está no Mac mini (proteção mínima)
1. **BIOS**: ativar "ligar automaticamente após falta de energia" (AC Power Loss → Power On).
2. **Nobreak (UPS)** ligando Mac mini + roteador Nokia + Deco. Sem o roteador no nobreak, o servidor fica ligado e sem internet.
3. **Serviços iniciando sozinhos**: conferir com `systemctl is-enabled traccar cloudflared-traccar` (os dois devem responder `enabled`).
4. **Backup diário** (seção 2.7 serve também para o Mac mini).
5. **Teste do J16 com o servidor desligado** (quando o aparelho chegar): ande com o carro uns 10 minutos com o Traccar parado, religue e veja se o trajeto aparece.

### 2.1 Escolher e criar o VPS
Requisitos mínimos para ~20 a 50 veículos:
- Linux (Ubuntu 24.04 LTS recomendado), **1 a 2 vCPU, 2 GB de RAM**, 20 GB de disco.
- **IP público fixo** (IPv4).
- De preferência datacenter no Brasil (menos latência), mas qualquer um funciona para rastreamento.
- Conferir o preço atual no site do provedor. Como o domínio já está na Hostinger, o VPS dela é uma opção; qualquer provedor serve.

Ao criar: escolher Ubuntu 24.04, cadastrar sua **chave SSH** e anotar o IP (`IP_VPS`).

### 2.2 Preparar o servidor
Conectar: `ssh root@IP_VPS` e rodar:

```bash
apt update && apt -y upgrade
timedatectl set-timezone America/Sao_Paulo
adduser rafael && usermod -aG sudo rafael        # usuário normal
rsync --archive --chown=rafael:rafael ~/.ssh /home/rafael   # copia a chave SSH
apt -y install ufw fail2ban unattended-upgrades unzip curl
ufw default deny incoming && ufw default allow outgoing
ufw allow 22/tcp          # SSH
ufw allow 5023/tcp        # rastreador J16 (protocolo GT06)
ufw --force enable
```

Importante: **a porta 8082 (painel) NÃO é aberta**. O painel só é acessado pelo túnel Cloudflare.
Depois, entre como `rafael` e desative o login de root por SSH (`PermitRootLogin no` em `/etc/ssh/sshd_config`, depois `systemctl restart ssh`).

### 2.3 Instalar o Traccar (mesma versão do Mac mini)
Versão atual em uso: **6.17.0**.

```bash
cd /tmp
wget https://github.com/traccar/traccar/releases/download/v6.17.0/traccar-linux-64-6.17.0.zip
unzip traccar-linux-64-6.17.0.zip
sudo ./traccar.run
sudo systemctl stop traccar        # vamos copiar a configuração antes de usar
```

### 2.4 Copiar configuração e dados do Mac mini
No **Mac mini**, para ter uma cópia consistente do banco, pare o Traccar:

```bash
sudo systemctl stop traccar
sudo tar czf /tmp/traccar-migracao.tar.gz /opt/traccar/conf /opt/traccar/data
sudo chown $USER /tmp/traccar-migracao.tar.gz
```

Mandar para o VPS (do Mac mini):

```bash
scp /tmp/traccar-migracao.tar.gz rafael@IP_VPS:/tmp/
```

No **VPS**:

```bash
sudo systemctl stop traccar
sudo tar xzf /tmp/traccar-migracao.tar.gz -C /
sudo systemctl start traccar
sudo systemctl status traccar --no-pager
```

Conferir no `/opt/traccar/conf/traccar.xml`:
- `web.address` = `127.0.0.1` (painel só local, acessado pelo túnel);
- `registration` = `false`;
- porta do GT06 (`gt06.port`) = `5023`;
- banco de dados: se for H2 (padrão), o arquivo vem em `/opt/traccar/data/database.mv.db` e já foi copiado.

O arquivo `traccar.xml` pode ter senha do banco. Não colar no chat nem em repositório.

### 2.5 Mover o túnel Cloudflare
**Regra de ouro: nunca deixar o túnel `rj-traccar` ligado nos dois lugares ao mesmo tempo.**

No **Mac mini**, copiar as credenciais do túnel:

```bash
sudo cp /etc/cloudflared/config.yml /etc/cloudflared/*.json /tmp/ && sudo chown $USER /tmp/config.yml /tmp/*.json
scp /tmp/config.yml /tmp/*.json rafael@IP_VPS:/tmp/
```

No **VPS**:

```bash
curl -L -o cloudflared.deb https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb
sudo dpkg -i cloudflared.deb
sudo mkdir -p /etc/cloudflared
sudo cp /tmp/config.yml /tmp/*.json /etc/cloudflared/
sudo nano /etc/cloudflared/config.yml     # conferir o caminho do arquivo .json em credentials-file
```

O `config.yml` deve conter o túnel `rj-traccar` (id `0bcb245d-ce5b-47c0-aab4-c1b04e2abada`) e a regra `traccar.rjdomotica.com → http://127.0.0.1:8082`.

Criar o serviço `/etc/systemd/system/cloudflared-traccar.service`:

```ini
[Unit]
Description=Cloudflare Tunnel rj-traccar
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=/usr/bin/cloudflared --no-autoupdate --config /etc/cloudflared/config.yml tunnel run rj-traccar
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

**Não iniciar ainda.** Só no momento da virada.

### 2.6 Virada (cutover)
Ensaiar a seção 2.4 antes uma vez. No dia:

1. Avisar os clientes com antecedência (WhatsApp): "manutenção de 20 minutos de madrugada".
2. No **Cloudflare DNS**: confirmar que `rastreio.rjdomotica.com` está com TTL 60 e **DNS only (nuvem cinza)**.
3. No **Mac mini**: `sudo systemctl stop traccar cloudflared-traccar`.
4. No **Mac mini**: **desligar o DDNS**, senão ele sobrescreve o registro com o IP de casa (`crontab -e`, comentar a linha do `/usr/local/bin/rj-ddns.sh`).
5. Refazer a cópia final do banco (seção 2.4) e restaurar no VPS.
6. No **VPS**: `sudo systemctl start traccar && sudo systemctl enable --now cloudflared-traccar`.
7. No **Cloudflare DNS**: mudar o registro **A** de `rastreio.rjdomotica.com` para `IP_VPS`.
8. Testes (seção 2.8).

### 2.7 Backup e monitoramento (no VPS)
Script `/usr/local/bin/backup-traccar.sh`:

```bash
#!/bin/bash
set -e
D=/var/backups/traccar; mkdir -p "$D"
systemctl stop traccar
tar czf "$D/traccar-$(date +%F).tar.gz" /opt/traccar/conf /opt/traccar/data
systemctl start traccar
find "$D" -name 'traccar-*.tar.gz' -mtime +14 -delete
```

Agendar às 04:00: `sudo chmod +x /usr/local/bin/backup-traccar.sh` e, no `sudo crontab -e`:

```
0 4 * * * /usr/local/bin/backup-traccar.sh
```

Além do backup local, copiar uma cópia **fora do servidor** (rclone para Google Drive ou snapshot semanal do provedor).

Monitoramento (ex.: UptimeRobot): checar `https://traccar.rjdomotica.com` (HTTP) e `rastreio.rjdomotica.com` porta **5023** (TCP), com alerta.

### 2.8 Checklist de testes após a virada
- [ ] `https://traccar.rjdomotica.com` abre o painel do Traccar e o login funciona.
- [ ] `nc -vz rastreio.rjdomotica.com 5023` (ou portchecker.co a partir de dados móveis) mostra porta aberta, já apontando para o IP do VPS.
- [ ] No VPS, `journalctl -u traccar -f` mostra o J16 reconectando (pode ser preciso reiniciar o rastreador).
- [ ] App em `app.rjdomotica.com`: login de um cliente, veículo no mapa, histórico.
- [ ] Painel admin: "Sincronizar com o rastreador" funciona (os segredos `TRACCAR_URL`, `TRACCAR_ADMIN_EMAIL`, `TRACCAR_ADMIN_SENHA` continuam os mesmos).
- [ ] Reiniciar o VPS de propósito e ver tudo voltando sozinho.

### 2.9 Plano de volta (rollback)
Manter o Mac mini intacto por 7 dias após a virada (com os serviços **parados**, não apagados). Se algo der errado:
1. VPS: `sudo systemctl stop traccar cloudflared-traccar`.
2. Cloudflare: registro A de `rastreio` de volta para o IP de casa (reativar o cron do DDNS).
3. Mac mini: `sudo systemctl start traccar cloudflared-traccar`.

Depois de 7 dias estável: remover a regra de porta 5023 no Deco, fechar `ufw` da 5023 no Mac mini e arquivar o backup final da cópia antiga.

### 2.10 Pendências ligadas ao servidor
- Renovar o domínio `rjdomotica.com` antes de 18/11/2027.
- Trocar o mapa base (OpenStreetMap com filtro escuro) por um provedor com chave (MapTiler/Stadia) quando houver muitos clientes.
- Avaliar PostgreSQL no lugar do H2 se a frota passar de algumas dezenas de veículos.
