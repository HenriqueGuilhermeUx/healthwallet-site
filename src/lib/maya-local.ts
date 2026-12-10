// Respostas locais da Maya — usadas ENQUANTO a função mydatamed-assistant
// do smart-bot-staff não existe (ver /api/staff/assistant: sem env, 503
// assistant_not_configured). Tudo aqui é função pura sobre o contexto
// só-leitura da /api/staff/context + a base de conhecimento curada: nenhum
// dado novo, nenhuma chamada externa, nenhum conteúdo clínico.
// Quando a assistente existir, ela responde e este arquivo vira só fallback.
//
// Rascunhos (Nível 1): a Maya prepara o trabalho inteiro e o profissional
// aprova com 1 toque. Nada é salvo/enviado sem esse toque.

import { SMARTBOTS_STANDARD_ANSWERS, type SmartbotsStandardAnswers } from '@/lib/smartbots'
import type { StaffContext } from '@/lib/staff-context'

export type MayaDraft =
  | {
      kind: 'crm_task'
      taskType: string
      title: string
      dueAt: string | null
      description: string
    }
  | { kind: 'smartbots_answer'; key: keyof SmartbotsStandardAnswers; label: string; text: string }
  | { kind: 'modo_brief'; topic: string; brief: string }

export type LocalAnswer = {
  text: string
  draft?: MayaDraft
  links?: { label: string; href: string }[]
}

const TASK_TYPE_LABELS: Record<string, string> = {
  reminder: 'Lembrete',
  follow_up: 'Follow-up',
  post_consultation: 'Pós-consulta',
  payment: 'Pagamento',
  document: 'Documento',
  manual: 'Manual',
}

const ANSWER_LABELS: Record<keyof SmartbotsStandardAnswers, string> = {
  horarios: 'Horários',
  convenio: 'Convênio',
  valores: 'Valores',
  endereco: 'Endereço',
  retorno: 'Retorno',
}

function norm(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function has(msg: string, ...words: string[]): boolean {
  return words.some((word) => msg.includes(word))
}

function timeOf(startsAt: string): string {
  if (!startsAt) return ''
  return new Date(startsAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

function tomorrowDate(): string {
  const date = new Date()
  date.setDate(date.getDate() + 1)
  return date.toISOString().slice(0, 10)
}

function formatDue(dueAt: string | null): string {
  if (!dueAt) return 'sem prazo'
  return new Date(dueAt).toLocaleDateString('pt-BR')
}

function agendaSummary(ctx: StaffContext): string {
  if (!ctx.agendaToday.available) return 'Não consegui ler a agenda agora — abra a página /agenda para conferir.'
  if (ctx.agendaToday.count === 0) return 'Hoje você não tem consultas marcadas — dia livre para encaixes.'
  const lines = ctx.agendaToday.items.map(
    (item) =>
      `• ${timeOf(item.startsAt)} — ${item.title || 'Atendimento'}${item.patientName ? ` (${item.patientName})` : ''}${item.status ? ` [${item.status}]` : ''}`,
  )
  return `Hoje você tem ${ctx.agendaToday.count} ${ctx.agendaToday.count === 1 ? 'consulta' : 'consultas'}:\n${lines.join('\n')}`
}

function crmSummary(ctx: StaffContext): string {
  if (!ctx.crmTasks.available) return 'Não consegui ler o CRM agora — abra a página /crm para conferir.'
  if (ctx.crmTasks.pending === 0) return 'Nenhuma tarefa pendente no CRM. Tudo em dia.'
  const overdue = ctx.crmTasks.items.filter((item) => item.dueAt && item.dueAt < ctx.generatedAt)
  const lines = ctx.crmTasks.items.slice(0, 8).map(
    (item) =>
      `• ${item.title} — ${TASK_TYPE_LABELS[item.taskType || ''] || item.taskType || 'tarefa'} — vence ${formatDue(item.dueAt)}${item.dueAt && item.dueAt < ctx.generatedAt ? ' (vencida)' : ''}`,
  )
  return `Você tem ${ctx.crmTasks.pending} ${ctx.crmTasks.pending === 1 ? 'tarefa pendente' : 'tarefas pendentes'} no CRM${overdue.length ? `, ${overdue.length} vencida(s)` : ''}:\n${lines.join('\n')}`
}

function daySummary(ctx: StaffContext): string {
  const parts = [agendaSummary(ctx), crmSummary(ctx)]
  if (ctx.handoffs.available) {
    parts.push(
      ctx.handoffs.pending > 0
        ? `Handoffs: ${ctx.handoffs.pending} aguardando atendimento humano no WhatsApp.`
        : 'Handoffs: nenhum aguardando humano.',
    )
  }
  if (ctx.signatures.available) {
    parts.push(
      ctx.signatures.pending > 0
        ? `Assinaturas: ${ctx.signatures.pending} documento(s) aguardando assinatura.`
        : 'Assinaturas: nenhuma pendente.',
    )
  }
  if (ctx.modo.available && ctx.modo.piecesPerMonth !== null) {
    parts.push(`Modo: ${ctx.modo.piecesPerMonth} peças/mês incluídas no seu plano.`)
  }
  return parts.join('\n\n')
}

function standardAnswerDraft(key: keyof SmartbotsStandardAnswers, text: string): LocalAnswer {
  return {
    text: `Rascunho da resposta padrão “${ANSWER_LABELS[key]}” (tom da clínica, baseado na resposta atual). Revise e toque em “Salvar resposta” — só então ela vai para o /whatsapp:`,
    draft: { kind: 'smartbots_answer', key, label: ANSWER_LABELS[key], text },
    links: [{ label: 'Abrir /whatsapp', href: '/whatsapp' }],
  }
}

/** Responde localmente com contexto + base de conhecimento. */
export function answerLocally(message: string, ctx: StaffContext): LocalAnswer {
  const msg = norm(message)
  const specialty = ctx.professional.specialty || 'sua especialidade'

  // Perguntas de paciente que viram rascunho de resposta padrão.
  if (has(msg, 'qual o valor', 'quanto custa', 'preco da consulta', 'valor da consulta', 'quanto e a consulta')) {
    return standardAnswerDraft('valores', SMARTBOTS_STANDARD_ANSWERS.valores)
  }
  if (has(msg, 'que horas', 'horario de atendimento', 'horario de funcionamento', 'quando atende', 'abre que horas')) {
    return standardAnswerDraft('horarios', SMARTBOTS_STANDARD_ANSWERS.horarios)
  }
  if (has(msg, 'convenio', 'plano de saude', 'aceita convenio', 'atende convenio')) {
    return standardAnswerDraft('convenio', SMARTBOTS_STANDARD_ANSWERS.convenio)
  }
  if (has(msg, 'onde fica', 'endereco', 'onde e a clinica', 'como chegar')) {
    return standardAnswerDraft('endereco', SMARTBOTS_STANDARD_ANSWERS.endereco)
  }
  if (has(msg, 'marcar retorno', 'agendar retorno', 'retorno')) {
    return standardAnswerDraft('retorno', SMARTBOTS_STANDARD_ANSWERS.retorno)
  }

  // Criar tarefa CRM (rascunho com aprovação).
  if (has(msg, 'cria', 'criar', 'crie', 'nova tarefa', 'novo follow') && has(msg, 'tarefa', 'follow', 'lembrete', 'pos consulta', 'pagamento')) {
    const isFollowUp = has(msg, 'follow')
    const nameMatch = message.match(/para\s+(?:a\s+|o\s+)?([A-ZÀ-Ú][a-zà-ú]+(?:\s+[A-ZÀ-Ú][a-zà-ú]+)?)/)
    const title = isFollowUp
      ? `Follow-up${nameMatch ? ` — ${nameMatch[1]}` : ' do paciente'}`
      : 'Lembrete do consultório'
    return {
      text: 'Preparei o rascunho da tarefa. Revise e toque em “Pode salvar” — só então ela entra no CRM:',
      draft: {
        kind: 'crm_task',
        taskType: isFollowUp ? 'follow_up' : 'reminder',
        title,
        dueAt: tomorrowDate(),
        description: 'Rascunho criado pela Maya a pedido do profissional.',
      },
      links: [{ label: 'Abrir /crm', href: '/crm' }],
    }
  }

  // Resumo do dia.
  if (has(msg, 'resumo do dia', 'resume o dia', 'resuma o dia', 'como esta meu dia', 'meu dia')) {
    return { text: daySummary(ctx), links: [{ label: 'Abrir /consultorio', href: '/consultorio' }] }
  }

  // Agenda de hoje.
  if (has(msg, 'hoje', 'agenda', 'consultas', 'atendimentos', 'o que tenho')) {
    return { text: agendaSummary(ctx), links: [{ label: 'Abrir /agenda', href: '/agenda' }] }
  }

  // Pendências do CRM.
  if (has(msg, 'pendente', 'pendencia', 'crm', 'follow up', 'vencido', 'vencida', 'tarefas')) {
    return { text: crmSummary(ctx), links: [{ label: 'Abrir /crm', href: '/crm' }] }
  }

  // Handoffs do SmartBots.
  if (has(msg, 'handoff', 'atendimento humano', 'aguardando humano', 'pediu humano', 'whatsapp')) {
    if (has(msg, 'ativar', 'liga', 'como ativo', 'conectar', 'configurar')) {
      return {
        text: 'Para ativar o bot do WhatsApp são 3 passos na página /whatsapp: 1) conectar o número da clínica (Kapso — sem número livre, você entra na fila de espera; nada é contratado sem você saber), 2) conectar a agenda Cal.com, 3) revisar as 5 respostas padrão e ligar o bot. O bot nunca diagnostica nem prescreve.',
        links: [{ label: 'Abrir /whatsapp', href: '/whatsapp' }],
      }
    }
    if (!ctx.handoffs.available) {
      return { text: 'Não consegui ler os handoffs agora — abra a página /whatsapp para conferir.' }
    }
    return {
      text:
        ctx.handoffs.pending > 0
          ? `${ctx.handoffs.pending} ${ctx.handoffs.pending === 1 ? 'paciente pediu' : 'pacientes pediram'} atendimento humano no WhatsApp e aguardam a recepção.`
          : 'Nenhum handoff aguardando humano no WhatsApp.',
      links: [{ label: 'Abrir /whatsapp', href: '/whatsapp' }],
    }
  }

  // Modo: créditos e brief de peça.
  if (has(msg, 'modo', 'credito', 'peca', 'post', 'marketing', 'sugere')) {
    if (has(msg, 'sugere', 'ideia', 'brief', 'peca', 'post')) {
      const brief = `Pauta: ${specialty} — tema da semana para o consultório.\n\nBrief: peça educativa curta sobre ${specialty}, tom acolhedor e linguagem simples, com chamada para agendamento. Formato sugerido: carrossel ou imagem única. Revisar antes de aprovar no /modo.`
      return {
        text: 'Preparei um rascunho de brief de peça da Modo. Revise e toque em “Criar rascunho na Modo” — só então ele vai para o bridge (como rascunho, sem publicar). Se o bridge não estiver configurado, eu copio o texto para você colar no /modo:',
        draft: { kind: 'modo_brief', topic: `${specialty} — tema da semana`, brief },
        links: [{ label: 'Abrir /modo', href: '/modo' }],
      }
    }
    const pieces = ctx.modo.piecesPerMonth
    return {
      text:
        pieces !== null
          ? `Você tem ${pieces} peças/mês incluídas no seu plano (1 crédito = 1 peça). Peças aprovadas por você, com selo “powered by Modo”. Nada publica sem a sua aprovação.`
          : 'Não consegui ler seu plano agora — os créditos da Modo são: Essencial 0, Profissional 12, Clínica 28 peças/mês (1 crédito = 1 peça).',
      links: [{ label: 'Abrir /modo', href: '/modo' }],
    }
  }

  // Respostas padrão do SmartBots.
  if (has(msg, 'resposta padrao', 'respostas padrao', 'escreve uma resposta', 'escrever resposta', 'resposta para')) {
    return standardAnswerDraft('valores', SMARTBOTS_STANDARD_ANSWERS.valores)
  }

  // DocWallet / assinaturas.
  if (has(msg, 'assinar', 'assinatura', 'docwallet', 'receita', 'atestado', 'clicksign', 'tarja preta')) {
    const pending = ctx.signatures.available ? ctx.signatures.pending : null
    return {
      text:
        'Para assinar, vá em /assinaturas: crie o documento e assine com o DocWallet. Receita de tarja preta (controlado) devolve 409 e vai para o ClickSign. Eu nunca assino sozinha.' +
        (pending !== null ? `\n\nAgora: ${pending} documento(s) aguardando assinatura.` : ''),
      links: [{ label: 'Abrir /assinaturas', href: '/assinaturas' }],
    }
  }

  // Consulta Assistida / Copiloto.
  if (has(msg, 'consulta assistida', 'copiloto', 'atendimento com ia', 'transcricao')) {
    return {
      text: 'A Consulta Assistida (/consulta-assistida) apoia o atendimento com IA e transcrição, e gera um rascunho de nota para você revisar. Eu só aponto que o rascunho existe — nunca resumo, interpreto ou sugiro conteúdo clínico.',
      links: [{ label: 'Abrir /consulta-assistida', href: '/consulta-assistida' }],
    }
  }

  // Como ativar / ensinar features.
  if (has(msg, 'como ativo', 'como ativar', 'como funciona', 'como uso', 'para que serve', 'ensina', 'explica')) {
    return {
      text: 'Posso te guiar nas ferramentas do portal:\n• WhatsApp (SmartBots): ativação em 3 passos em /whatsapp — conectar número, agenda Cal.com e revisar as respostas padrão.\n• Agenda: fonte oficial Cal.com, em /agenda.\n• Marketing (Modo): créditos e peças em /modo, 1 crédito = 1 peça.\n• Assinaturas: DocWallet em /assinaturas.\n• CRM: tarefas e follow-ups em /crm.\n\nMe diga qual delas você quer usar — por exemplo, “como ativo o bot?” ou “sugere uma peça da Modo”.',
    }
  }

  // Fallback: o que ela sabe fazer.
  return {
    text: 'Posso ajudar com a operação do consultório:\n• “O que tenho hoje?” — agenda do dia\n• “Me resume o dia” — agenda + CRM + handoffs + assinaturas\n• “O que está pendente?” — tarefas do CRM\n• “Cria um follow-up para a Ana” — rascunho de tarefa (você aprova antes de salvar)\n• “Escreve uma resposta para qual o valor da consulta?” — rascunho de resposta padrão\n• “Sugere uma peça da Modo” — rascunho de brief\n• “Como ativo o bot do WhatsApp?” — passo a passo\n\nNão diagnostico, não receito e não vejo dados clínicos.',
  }
}
