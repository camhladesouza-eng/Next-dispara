// ============================================================
// Next Dispara — Webhook do Mercado Pago (SERVIDOR)
// ------------------------------------------------------------
// O Mercado Pago chama esta URL quando um pagamento muda de
// status. Aqui a gente confirma o pagamento na API oficial e
// só então libera/pausa a área da empresa no Supabase.
// Sem credenciais, nada é liberado nem cobrado: só registra o aviso.
// ============================================================


export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ erro: "Método não permitido." });

  const token = process.env.MERCADO_PAGO_ACCESS_TOKEN;
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY; // só servidor!
  if (!token || !supabaseUrl || !serviceKey) {
    // Responde 200 para o Mercado Pago não ficar reenviando, mas não libera nada.
    console.warn("Webhook recebido sem credenciais configuradas — nada foi liberado.");
    return res.status(200).json({ ok: true, aviso: "Integração ainda não conectada." });
  }

  try {
    const pagamentoId = req.body?.data?.id || req.query?.["data.id"];
    if (!pagamentoId) return res.status(200).json({ ok: true });

    // 1) Confirma o pagamento direto na API do Mercado Pago (nunca confiar só no aviso).
    const resp = await fetch(`https://api.mercadopago.com/v1/payments/${pagamentoId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resp.ok) return res.status(200).json({ ok: true, aviso: "Pagamento não confirmado." });
    const pagamento = await resp.json();

    // external_reference = "empresaId:planoId" (definido no checkout)
    const [empresaId, planoId] = String(pagamento.external_reference || "").split(":");
    if (!empresaId || !planoId) return res.status(200).json({ ok: true });

    const aprovado = pagamento.status === "approved";
    const forma = pagamento.payment_type_id === "ticket" ? "boleto"
      : pagamento.payment_type_id === "bank_transfer" ? "pix" : "cartao";

    const cabecalhos = {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    };

    // 2) Registra a cobrança no histórico.
    await fetch(`${supabaseUrl}/rest/v1/cobrancas`, {
      method: "POST",
      headers: cabecalhos,
      body: JSON.stringify({
        empresa_id: empresaId,
        plano_id: planoId,
        valor: pagamento.transaction_amount,
        forma,
        status: aprovado ? "aprovada" : "pendente",
        mercado_pago_id: String(pagamento.id),
        pago_em: aprovado ? new Date().toISOString() : null,
      }),
    });

    // 3) Se aprovou, ativa a empresa. Pacote diário libera aquele dia;
    //    planos mensais (Básico/Profissional) são recorrentes.
    if (aprovado) {
      const vencimento = new Date();
      vencimento.setDate(vencimento.getDate() + (planoId.startsWith("pacote-") ? 1 : 30));
      await fetch(`${supabaseUrl}/rest/v1/assinaturas?empresa_id=eq.${empresaId}`, {
        method: "PATCH",
        headers: cabecalhos,
        body: JSON.stringify({ plano_id: planoId, status: "ativa", vencimento: vencimento.toISOString() }),
      });
      await fetch(`${supabaseUrl}/rest/v1/empresas?id=eq.${empresaId}`, {
        method: "PATCH",
        headers: cabecalhos,
        body: JSON.stringify({ status: "ativa" }),
      });
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error("Erro no webhook do Mercado Pago:", e?.message);
    return res.status(200).json({ ok: true });
  }
}
