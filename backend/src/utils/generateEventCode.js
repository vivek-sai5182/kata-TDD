import { randomInt } from 'crypto'

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const DIGITS = '0123456789'

// Picks one character at random from a string
const pick = (chars) => chars[randomInt(chars.length)]

// Shuffles an array in place (Fisher-Yates), using a cryptographic random source
const shuffle = (items) => {
    for (let i = items.length - 1; i > 0; i--) {
        const j = randomInt(i + 1)
        const temp = items[i]
        items[i] = items[j]
        items[j] = temp
    }
    return items
}

export const generateEventCode = () => {
    const characters = [
        pick(LETTERS),
        pick(LETTERS),
        pick(DIGITS),
        pick(DIGITS),
        pick(DIGITS),
        pick(DIGITS),
        pick(DIGITS),
    ]
    return shuffle(characters).join('')
}