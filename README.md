# ABODI CHAT | عبودي شات

Private, real-time writing space for exactly two participants.

## Approved stack
- Next.js + TypeScript
- Neon PostgreSQL for persistent room state
- Server-managed authentication sessions
- WebSocket for live draft updates
- Render for deployment

## Product behavior
- Two-person private rooms joined through QR invitations.
- The server enforces a maximum of two participants per room.
- Each participant has an independent live draft.
- The latest completed message remains visible while either participant writes.
- Completing a draft replaces the previous completed message.
- Clearing a draft removes it from the other participant's live view.
- No conversation history is retained.

## Database
The initial schema is in `database/migrations/0001_initial_schema.sql`.
It stores rooms, two participant slots, hashed invitation/session tokens, one live draft per participant, and only the latest completed message. It deliberately does not create a message-history table.

## Visual identity
- Background: `#080808`
- English text: `#FFFFFF`
- Arabic text: `#4169E1`

## Status
Initial database schema created in Neon PostgreSQL. Application authentication and WebSocket implementation remain separate tasks. Configure database credentials as server-only environment variables; never expose them to the browser.
