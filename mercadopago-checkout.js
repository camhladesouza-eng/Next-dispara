// ============================================================
// Next Dispara — Checkout/assinatura Mercado Pago (SERVIDOR)
// ------------------------------------------------------------
// Roda na hospedagem (ex.: função serverless da Vercel).
// O Access Token fica SÓ na variável de ambiente do servidor:
// nunca no código, nunca no chat, nunca no navegador do cliente.
// Sem credencial, esta função NÃO cobra nada: só avisa o que falta.
// Nunca guardamos dados de cartão: o pagamento acontece na
// página segura do Mercado Pago (Pix, cartão ou boleto).
// ============================================================

const PLANOS = {
  diario:         { nome: "Next Dispara — Diário (500 números naquele dia)", valor: 99.99 },
  mensal:         { nome: "Next Dispara — Mensal (1.000 números/dia)",       valor: 1800.0 },
  premium:        { nome: "Next Dispara — Premium (5.000 números/dia)",      valor: 6899.0 },
  "premium-plus": { nome: "Next Dispara — Premium Plus (10.000 números/dia)", valor: 9999.0 },
  // enterprise: sob consulta — valor combinado, sem checkout automático
};

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ erro: "Método não permitido." });

  const token = process.env.MERCADO_PAGO_ACCESS_TOKEN;
  if (!token) {
    return res.status(503).json({
      erro: "Pagamento ainda não conectado: falta a variável MERCADO_PAGO_ACCESS_TOKEN no servidor. Nenhuma cobrança foi feita.",
    });
  }

  const { planoId, emailCliente, empresaId } = req.body || {};
  const plano = PLANOS[planoId];
  if (!plano) {
    return res.status(400).json({ erro: "Plano inválido. Enterprise é sob consulta, fale com a Next Dispara." });
  }
  if (!emailCliente || !empresaId) {
    return res.status(400).json({ erro: "Informe o e-mail do cliente e a empresa." });
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "";
  try {
    // Cria a preferência de pagamento no Mercado Pago.
    // (Para assinatura recorrente mensal, usar a API de Assinaturas/Preapproval
    //  do Mercado Pago com o mesmo token — ver README, passo do Mercado Pago.)
    const resposta = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        items: [{ title: plano.nome, quantity: 1, unit_price: plano.valor, currency_id: "BRL" }],
        payer: { email: emailCliente },
        external_reference: `${empresaId}:${planoId}`,
        back_urls: {
          success: `${siteUrl}/painel.html?pagamento=sucesso`,
          failure: `${siteUrl}/painel.html?pagamento=falha`,
          pending: `${siteUrl}/painel.html?pagamento=pendente`,
        },
        notification_url: `${siteUrl}/api/mercadopago-webhook`,
      }),
    });
    const dados = await resposta.json();
    if (!resposta.ok) {
      return res.status(502).json({ erro: "O Mercado Pago recusou a criação da cobrança.", detalhe: dados?.message || null });
    }
    // O cliente é redirecionado para a página segura do Mercado Pago.
    return res.status(200).json({ urlPagamento: dados.init_point, referencia: dados.id });
  } catch (e) {
    return res.status(502).json({ erro: "Falha ao falar com o Mercado Pago. Nenhuma cobrança foi feita." });
  }
}
