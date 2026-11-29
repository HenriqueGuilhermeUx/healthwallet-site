// Chamada mínima à Responses API da OpenAI com saída em JSON validado por schema.
export async function openaiJson<T = any>({
  name,
  schema,
  system,
  content,
  timeoutMs = 25000,
}: {
  name: string
  schema: Record<string, any>
  system: string
  content: any[]
  timeoutMs?: number
}): Promise<T> {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) throw new Error('OPENAI_API_KEY não configurada')
  const model = process.env.OPENAI_PRECHECK_MODEL || 'gpt-4.1-mini'

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0,
        store: false,
        input: [
          { role: 'system', content: [{ type: 'input_text', text: system }] },
          { role: 'user', content },
        ],
        text: { format: { type: 'json_schema', name, schema, strict: true } },
      }),
    })
    const data = await response.json().catch(() => null)
    if (!response.ok) {
      throw new Error(data?.error?.message || `OpenAI respondeu ${response.status}`)
    }
    const text =
      data?.output_text ||
      (data?.output || [])
        .flatMap((item: any) => item?.content || [])
        .find((part: any) => part?.type === 'output_text')?.text
    if (!text) throw new Error('Resposta vazia da IA')
    return JSON.parse(text) as T
  } finally {
    clearTimeout(timer)
  }
}
