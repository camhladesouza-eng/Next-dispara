// Configuração pública da Next Dispara (sem segredos aqui!)
// A chave "anon" do Supabase é pública por natureza: quem protege os
// dados são as políticas de segurança (RLS) do banco. NUNCA cole aqui
// a chave service_role, token do WhatsApp ou do Mercado Pago.
window.NEXT_DISPARA_CONFIG = {
  // Cole aqui os dados do projeto "Next dispara" no Supabase:
  // Project Settings > Data API (URL) e API Keys (anon public).
  supabaseUrl: "https://wdjvwaesoxuqfjolzkmc.supabase.co",      // ex.: "https://abcdefgh.supabase.co"
  supabaseAnonKey: "sb_publishable__HtEO8RZu-ybdsEgAuDp0A_BSQVB8pJ",  // chave pública "anon"

  // Troque o WhatsApp abaixo pelo número comercial oficial quando for publicar.
  // Formato: código do país + DDD + número, só dígitos. Ex.: "5538999990000"
  whatsappComercial: "",
  mensagemWhatsapp: "Olá! Quero conhecer a Next Dispara e começar o teste grátis de 3 dias.",
};
