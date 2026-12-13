const clients = new Map()

export const addClient = (eventCode, res) => {
    if (!clients.has(eventCode)) clients.set(eventCode, new Set())
    clients.get(eventCode).add(res)
}

export const removeClient = (eventCode, res) => {
    const set = clients.get(eventCode)
    if (!set) return
    set.delete(res)
    if (set.size === 0) clients.delete(eventCode)
}

export const broadcast = (eventCode, eventName, data) => {
    const set = clients.get(eventCode)
    if (!set) return
    const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`
    for (const res of set) res.write(payload)
}

export const broadcastSeats = (eventCode, seatsAvailable) =>
    broadcast(eventCode, 'seats', { seatsAvailable })