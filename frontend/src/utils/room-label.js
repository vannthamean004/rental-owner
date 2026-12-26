export function formatRoomLabel(value) {
  const roomNumber = String(value ?? '')
    .trim()
    .replace(/^(?:unit|room)(?:\s*(?:no\.?|number))?\s*/i, '')
    .trim();
  return roomNumber ? `Room ${roomNumber}` : 'Room —';
}
