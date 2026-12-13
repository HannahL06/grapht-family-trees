import client from './client'

export async function sendContactMessage(message) {
  await client.post('/contact', { message })
}
