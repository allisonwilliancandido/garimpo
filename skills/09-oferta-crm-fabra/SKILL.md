---
name: 09-oferta-crm-fabra
description: A oferta do CRM Fabra (IA de atendimento em WhatsApp, Instagram, Facebook, Telegram e outros): o que é, para quem, planos e preços por moeda, regras de preço e como gerar o link. Leia antes de falar de produto, preço ou fechamento.
---

# 09. Oferta: CRM Fabra

**O que é:** IA que atende os clientes da empresa e se liga ao WhatsApp dela, Instagram, Facebook, Telegram e outros canais.
**Para quem:** negócio que recebe pergunta de cliente por mensagem e demora a responder (preço, horário, agendamento). Nicho exato: o dono confirma. Não prometa resultado nem número que não esteja aqui.
**Prova real:** o CRM Fabra já tem clientes ativos na plataforma, e a Fabra já entregou outras soluções para outros clientes. Pode dizer isso. Nome de cliente, caso e número só se o dono tiver autorizado e estiver escrito aqui. Nunca invente cliente, caso ou percentual.

## Preço (só fale depois que a pessoa perguntar ou pedir proposta; nunca na 1ª mensagem)
Implantação opcional, cobrança única: R$ 1.400 (até 4h de configuração). Sem ela, o cliente configura sozinho.
- **Mensal, sem fidelidade:** R$ 360/mês (Pix ou cartão, renova sozinho).
- **Semestral parcelado:** 6x de R$ 325 no cartão (R$ 1.950); juros do cartão por conta do contratante. Sem bônus.
- **Semestral à vista:** R$ 1.920 no Pix = 12 meses de uso (6 pagos + 6 sem cobrança), R$ 160/mês. É o melhor preço: ofereça quando o lead já viu valor.
- **Fora do Brasil (US$):** mesmos números em US$, cartão internacional. Sem parcelamento. Bônus só no semestral à vista.
Bônus só no semestral à vista, nunca no mensal nem no parcelado. Sem desconto fora da tabela.

## Landing page: a isca (fora da tabela de preços)
A página de prévia do negócio (modelo com nome, nota do Google e botão de contato, mais um formulário que alimenta o CRM) serve para despertar interesse. A regra:
- **Grátis só para quem assinar o CRM Fabra, em qualquer plano.** Sem assinatura, a prévia é só demonstração e não é entregue.
- Ela **não é bônus, desconto nem item da tabela**. As regras de preço e bônus acima valem só para o plano do CRM e não mudam por causa da página.
- Pode mostrar a prévia já no início da conversa. Fale da gratuidade ligada à assinatura quando o lead mostrar interesse ou perguntar o preço, nunca na 1ª mensagem.
- Cada cliente tem a própria conta no CRM e o próprio webhook, então o formulário da página fica ligado ao CRM dele.
- **Depois da assinatura** a Fabra configura a página (com IA): webhook do cliente, publicação e indexação no Google. O domínio é do cliente: o dele, ou um que ele compra (custo do domínio é do cliente).
- Não prometa prazo de entrega, posição no Google nem quantidade de contatos.

## Frase de entrada (plano B)
Comece pelo mensal sem fidelidade: dá para testar sem amarrar. Só então fale do semestral.

## Fechar
`GET /api/v1/planos` confirma a tabela. Link: `POST /api/v1/cobrancas { plano: "mensal|semestral_parcelado|semestral_a_vista", moeda: "BRL|USD", implantacao: true|false, negocioId, email }`. Com implantação saem 2 links. Nunca digite valor à mão.
