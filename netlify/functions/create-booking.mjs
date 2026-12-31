import { createBookingHandler } from '../lib/handlers.js'
import { respond } from '../lib/http.js'

export default (request) => respond(request, createBookingHandler)
