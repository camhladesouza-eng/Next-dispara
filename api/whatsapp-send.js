// ============================================================
// Next Dispara — Envio oficial no WhatsApp (SERVIDOR)
// ------------------------------------------------------------
// Envia UMA mensagem pela API oficial da Meta (WhatsApp Business
// Platform), usando modelo APROVADO. Se houver imagem, ela vai
// como cabeçalho de mídia do modelo aprovado.
// O token fica SÓ na variável de ambiente do servidor.
// Sem credencial, NADA é enviado: só avisa o que falta.
//
// Regras que o sistema deve conferir ANTES de chamar esta função:
//  * contato autorizou receber (origem_autorizacao registrada);
//  * contato não respondeu SAIR (bloqueado_sair = false);
//  * uso do dia abaixo do limite do plano (campanhas ilimitadas,
//    limite é só de números/dia) e abaixo do limite liberado
//    pela Meta para a empresa — excedente fica na fila;
//  * empresa ativa (teste válido ou plano pago), nunca bloqueada.
// ============================================================

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ erro: "Método não permitido." });

  const token = process.env.WHATSAPP_TOKEN;                 // só servidor
  const phoneNumberIdPadrao = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token) {
    return res.status(503).json({
      erro: "WhatsApp oficial ainda não conectado: falta a variável WHATSAPP_TOKEN no servidor. Nenhuma mensagem foi enviada.",
    });
  }

  const { telefone, nomeModeloMeta, idioma = "pt_BR", imagemUrl, phoneNumberId } = req.body || {};
  const remetenteId = phoneNumberId || phoneNumberIdPadrao;
  if (!telefone || !nomeModeloMeta || !remetenteId) {
    return res.status(400).json({ erro: "Informe telefone, modelo aprovado na Meta e o número remetente." });
  }

  const componentes = [];
  if (imagemUrl) {
    // Imagem como cabeçalho de mídia do modelo aprovado.
    componentes.push({
      type: "header",
      parameters: [{ type: "image", image: { link: imagemUrl } }],
    });
  }

  try {
    const resposta = await fetch(`https://graph.facebook.com/v21.0/${remetenteId}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: String(telefone).replace(/\D/g, ""),
        type: "template",
        template: {
          name: nomeModeloMeta,
          language: { code: idioma },
          ...(componentes.length ? { components: componentes } : {}),
        },
      }),
    });
    const dados = await resposta.json();
    if (!resposta.ok) {
      return res.status(502).json({
        erro: "A Meta recusou o envio. Nada foi enviado para este contato.",
        detalhe: dados?.error?.message || null,
      });
    }
    return res.status(200).json({ ok: true, mensagemId: dados?.messages?.[0]?.id || null });
  } catch (e) {
    return res.status(502).json({ erro: "Falha ao falar com a Meta. Nenhuma mensagem foi enviada." });
  }
}
