# Next Dispara — plataforma de disparo oficial no WhatsApp

Este é o código da **Next Dispara** pronto para subir no GitHub e publicar numa hospedagem.
Decisão da Nex (24/12/2026): **criar a plataforma primeiro, registrar o domínio por último.**

> ⚠️ Estado atual: código pronto para publicar, em **modo de teste**.
> Nada aqui envia mensagem de verdade nem cobra ninguém até você conectar
> o WhatsApp oficial (Meta) e o Mercado Pago, seguindo os passos abaixo.

---

## 1. O que é cada peça (bem simples)

Pensa numa casa:

| Peça | Papel | Onde fica |
|---|---|---|
| **GitHub** | A gaveta que guarda o código, com todas as versões | github.com |
| **Supabase** | O arquivo da casa: login das empresas, contatos, campanhas, pagamentos | supabase.com |
| **Hospedagem** (ex.: Vercel) | O terreno ligado 24 horas, onde o site roda de verdade | vercel.com |
| **Domínio** (`nextdispara.com.br`) | O endereço da casa — **fica por último** | registro.br |
| **Mercado Pago** | Recebe o pagamento dos clientes (Pix, cartão, boleto) | mercadopago.com.br |
| **Meta / WhatsApp oficial** | Autoriza e entrega as mensagens no WhatsApp | business.facebook.com |

Você não precisa programar: sua parte são as **contas no seu nome**. O código já está pronto aqui.

## 2. O que tem neste projeto

```
next-dispara-app/
├── index.html                  ← página de vendas pública (aparece no Google)
├── painel.html                 ← painel do cliente + área da dona
├── assets/
│   ├── config.js               ← WhatsApp comercial da página (preencher)
│   ├── style.css               ← visual da página de vendas
│   ├── painel.css              ← visual do painel
│   └── painel.js               ← lógica do painel (modo de teste)
├── api/                        ← funções do servidor (rodam na hospedagem)
│   ├── mercadopago-checkout.js ← cria a cobrança no Mercado Pago
│   ├── mercadopago-webhook.js  ← confirma pagamento e libera a área
│   └── whatsapp-send.js        ← envia pela API oficial da Meta
├── supabase/
│   └── schema.sql              ← banco de dados completo (rodar no Supabase)
├── .env.example                ← nomes das chaves (sem nenhum segredo)
└── README.md                   ← este guia
```

### Regras da plataforma (já aplicadas no código e no banco)

- **Campanhas ilimitadas** em todos os planos e pacotes — o limite é só de **números de disparo por dia** (nos pacotes, o volume comprado), somando todas as campanhas. Excedente fica na fila para o dia seguinte.
- **Teste grátis:** 3 dias, **100 números por dia**, campanhas ilimitadas, **sem cartão**. Depois pausa até pagar um plano.
- **Planos e pacotes (tabela de 25/12/2026):** o cliente escolhe **OU um plano mensal OU um pacote diário** — são separados, não somam.
  - **Básico — R$ 99/mês:** disparo de mensagens em massa · importação de contatos por planilha/CSV · personalização básica das mensagens · agendamento de campanhas · relatório de envios.
  - **Profissional — R$ 139/mês:** todos os recursos do Básico + personalização com nome do contato · campanhas segmentadas · agendamento de múltiplas campanhas · relatórios de desempenho · gerenciamento de listas · suporte prioritário.
  - A diferença dos mensais é por **recursos**; limite diário dos mensais ainda não foi definido (no código, sem trava do plano — vale o limite liberado pela Meta no envio real).
  - **Pacotes de disparos diários (avulsos, naquele dia):** até 1.000 números **R$ 10,90** · até 3.000 **R$ 30,90** · até 5.000 **R$ 50,90** · até 10.000 **R$ 90,90**.
- **Tarifa da Meta cobrada à parte** em todos os planos e pacotes. No envio real vale também o limite diário liberado pela Meta para a empresa, o menor dos dois.
- **Capacidade:** até **50 números remetentes conectados** no total da plataforma (contador X/50 só na visão da dona).
- Quem responde **SAIR** é bloqueado automaticamente das próximas campanhas.
- A **área do administrador é exclusiva da dona** e **nunca aparece na plataforma do cliente**. Em produção, isso é garantido no servidor (Supabase Auth + políticas RLS do `schema.sql`), não só escondendo botão na tela. Use o botão **“Ver como cliente”** para conferir a visão do cliente.
- Pagamento via **Mercado Pago** (Pix, cartão de crédito ou boleto). **Nunca guardamos dados de cartão** — o cliente paga na página segura do Mercado Pago.

---

## 3. Passo a passo para colocar no ar

Faça **um passo de cada vez**. Se travar em alguma tela, manda um print que eu te mostro onde tocar.

### Passo 1 — Subir o código no GitHub

1. Entre em **github.com** com a sua conta.
2. Toque em **New repository** (novo repositório), nome: `next-dispara`.
3. Suba **todos os arquivos desta pasta** (pelo botão “uploading an existing file” ou me peça os arquivos um por um, igual fizemos com o site da Davi Eletrônica).
4. Confira: o arquivo `.env.example` pode ir (só tem nomes). **Nenhuma chave/senha/token vai para o GitHub, nunca.**

### Passo 2 — Criar o projeto no Supabase e rodar o banco

1. Entre em **supabase.com** e crie um projeto chamado `next-dispara` (guarde a senha do banco num lugar seguro, fora do chat).
2. No menu, abra **SQL Editor**, cole o conteúdo inteiro de `supabase/schema.sql` e clique em **Run**.
3. Em **Authentication > Users**, crie o seu usuário (seu e-mail e uma senha sua).
4. Volte ao **SQL Editor** e rode o comando que está no final do `schema.sql`, trocando pelo seu e-mail — é isso que te torna a **dona/administradora** da plataforma.
5. Em **Settings > API**, você vai ver a **URL do projeto** e as chaves `anon` e `service_role`. Não cole essas chaves no chat: elas vão direto nas variáveis da hospedagem (passo 3).

> **Seu banco já estava criado antes de 25/12/2026 (tabela de preços antiga)?**
> Não precisa rodar o `schema.sql` inteiro de novo. Abra o **SQL Editor** do Supabase,
> copie só o bloco final **“ATUALIZAÇÃO DA TABELA DE PREÇOS (25/12/2026)”** do
> `supabase/schema.sql`, cole e clique em **Run**. Ele cadastra Básico, Profissional e os
> 4 pacotes diários e desativa os planos antigos sem apagar histórico. Pode rodar de novo
> sem duplicar nada.

### Passo 3 — Publicar na hospedagem (ex.: Vercel)

1. Entre em **vercel.com** com a sua conta do GitHub.
2. **Add New > Project** e escolha o repositório `next-dispara`.
3. Antes de publicar, abra **Environment Variables** e cadastre os nomes do `.env.example`, colando os valores na página segura da hospedagem:
   - `NEXT_PUBLIC_SITE_URL` — por enquanto, o endereço que a hospedagem der (ex.: `https://next-dispara.vercel.app`)
   - `SUPABASE_URL` e `SUPABASE_ANON_KEY` — do passo 2
   - `SUPABASE_SERVICE_ROLE_KEY` — do passo 2 (só servidor)
   - `MERCADO_PAGO_ACCESS_TOKEN` — do passo 4 (pode deixar para depois)
   - `WHATSAPP_TOKEN` e `WHATSAPP_PHONE_NUMBER_ID` — do passo 5 (pode deixar para depois)
4. Clique em **Deploy**. Pronto: a página de vendas e o painel ficam no ar no endereço da hospedagem, ainda em modo de teste.

### Passo 4 — Conectar o Mercado Pago (receber dos clientes)

Você já tem conta e já criou a aplicação no Mercado Pago Developers. Falta ativar as credenciais de produção:

1. Abra **mercadopago.com.br/developers/panel** e entre na sua aplicação.
2. No menu, toque em **Credenciais de produção** e ative o ambiente de produção (setor de atuação + site do negócio — quando o domínio existir, use o site da Next Dispara).
3. Copie o **Access Token de produção** (começa com `APP_USR-`).
4. Cole **somente** na variável `MERCADO_PAGO_ACCESS_TOKEN` da hospedagem (página segura). **Nunca no chat, nunca no código, nunca no GitHub.**
5. Publique de novo (redeploy) na hospedagem para a chave valer.

A partir daí, o checkout (`api/mercadopago-checkout.js`) cria a cobrança e o webhook (`api/mercadopago-webhook.js`) confirma o pagamento e libera a área sozinho: pacote diário libera aquele dia; planos mensais (Básico/Profissional) são recorrentes; sem pagamento, a área pausa.

### Passo 5 — Conectar o WhatsApp oficial (Meta)

1. Verifique a empresa no portfólio da Meta (CCMEI + cartão CNPJ, dados exatamente como no documento). Documentos só dentro da tela oficial da Meta, nunca no chat.
2. Conecte o número remetente pelo caminho oficial (coexistência: o mesmo número continua no aplicativo WhatsApp Business e também funciona na plataforma), por parceiro oficial ou provedor de tecnologia autorizado.
3. Crie os primeiros **modelos de mensagem** e aguarde a aprovação da Meta (imagem entra como cabeçalho de mídia do modelo aprovado).
4. Cole o token e o `phone_number_id` nas variáveis `WHATSAPP_TOKEN` e `WHATSAPP_PHONE_NUMBER_ID` da hospedagem (página segura, nunca no chat).
5. Faça um primeiro disparo real **pequeno**, só para números internos, e confira entrega e respostas.

Lembretes: só contatos que autorizaram, com origem registrada; quem responder SAIR sai da lista; o limite real do dia é o menor entre o plano/pacote e a faixa liberada pela Meta (começa em 250 pessoas/dia e sobe com verificação e bom desempenho).

### Passo 6 — Por último: domínio, endereço próprio e Google

1. Registre **`nextdispara.com.br`** no **registro.br** (conferir disponibilidade na hora; cerca de R$ 40/ano), no seu nome/CNPJ.
2. Na hospedagem, adicione o domínio ao projeto — ela mostra os registros para apontar no Registro.br. Eu te guio tela a tela.
3. Troque `NEXT_PUBLIC_SITE_URL` para `https://www.nextdispara.com.br` e publique de novo.
4. Atualize o **site do negócio** na aplicação do Mercado Pago para o endereço novo.
5. Preencha o WhatsApp comercial em `assets/config.js` (só dígitos, com país e DDD).
6. Cadastre o site no **Google Search Console** (search.google.com/search-console) para a página de vendas aparecer nas buscas. O painel dos clientes continua atrás de login — o Google não mostra dado de ninguém.

---

## 4. Checklist do que falta para rodar de verdade

- [ ] Código no GitHub (passo 1)
- [ ] Projeto Supabase criado + `schema.sql` rodado + você como dona (passo 2)
- [ ] Publicado na hospedagem com as variáveis cadastradas (passo 3)
- [ ] Login real ligado ao Supabase Auth (substituir o login demonstrativo do painel)
- [ ] Mercado Pago conectado e cobrança real testada com valor pequeno (passo 4)
- [ ] Empresa verificada na Meta (passo 5)
- [ ] Número conectado oficialmente + modelos aprovados + disparo real pequeno testado (passo 5)
- [ ] Termos de uso, privacidade e regras anti-spam publicados
- [ ] Domínio registrado e apontado (passo 6, por último)
- [ ] URL trocada no Mercado Pago + Google Search Console (passo 6)
- [ ] Primeiros clientes no teste grátis de 3 dias

## 5. Segurança (regras que não mudam)

- Senha, token e documento **nunca** vão no chat, no código ou no GitHub — só nas páginas oficiais/seguras de cada serviço.
- Chaves marcadas “só servidor” (`SUPABASE_SERVICE_ROLE_KEY`, `MERCADO_PAGO_ACCESS_TOKEN`, `WHATSAPP_TOKEN`) nunca aparecem no navegador do cliente.
- Nada de conexão não oficial por QR Code, lista fria/comprada ou disparo sem autorização.
- Não prometer resultado garantido nas mensagens dos clientes.
