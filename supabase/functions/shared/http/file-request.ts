export async function readFileRequest(request: Request) {
  if (!request.headers.get('content-type')?.startsWith('multipart/form-data'))
    return { input: (await request.json()) as unknown, file: null }

  const form = await request.formData()
  const file = form.get('file')

  return {
    input: JSON.parse(String(form.get('input'))) as unknown,
    file: file instanceof File ? file : null,
  }
}
