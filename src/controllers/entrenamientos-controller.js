import { Router } from 'express'
import { StatusCodes } from 'http-status-codes'
import EntrenamientosService from '../services/entrenamientos-service.js'
import EntrenamientoXJugador from '../services/entrenamientoxjugador.js'
import { verificarToken, requiereRol } from '../middlewares/auth-middleware.js'
import ListaEsperaService from '../services/lista-espera-service.js'
import moderacionService from '../services/moderacion-service.js'
import multer from 'multer'

const router = Router()
const service = new EntrenamientosService()
const service2 = new EntrenamientoXJugador()

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const permitidos = ['image/jpeg', 'image/png', 'image/webp']
    permitidos.includes(file.mimetype)
      ? cb(null, true)
      : cb(new Error('Solo se permiten imágenes JPG, PNG o WEBP'))
  }
})

// GET /api/entrenamientos
router.get('/', async (req, res) => {
  try {
    // support optional filters via query string
    const hasFilters = Object.keys(req.query || {}).length > 0
    const list = hasFilters
      ? await service.getAllAsyncWithFilters(req.query)
      : await service.getAllAsync()
    res.status(StatusCodes.OK).json(list)
  } catch (error) {
    res.status(error.status || StatusCodes.INTERNAL_SERVER_ERROR).json({ error: error.message })
  }
})

// GET /api/entrenamientos/deporte?idJugador=...
// ejemplo GET /api/entrenamientos/deporte?idJugador=5
router.get('/deporte', async (req, res) => {
  try {
    const idJugador = req.query.idJugador || req.query.id
    if (!idJugador) throw { status: 400, message: 'El id del jugador es obligatorio' }
    const entrenamientosDeporte = await service2.getAllDeporteAsync(idJugador)
    res.status(StatusCodes.OK).json(entrenamientosDeporte)
  } catch (error) {
    res.status(error.status || StatusCodes.INTERNAL_SERVER_ERROR).json({ error: error.message })
  }
})

// GET /api/entrenamientos/mios?identrenador=N — Solo el entrenador autenticado puede ver sus propios entrenamientos
router.get('/mios', verificarToken, requiereRol('entrenador'), async (req, res) => {
  try {
    const identrenador = req.query.identrenador
    if (!identrenador || isNaN(Number(identrenador))) {
      return res.status(StatusCodes.BAD_REQUEST).json({
        error: 'El parámetro identrenador es obligatorio y debe ser numérico'
      })
    }
    // Fuerza el filtro: aunque vengan otros query params, identrenador no es negociable
    const filtros = { ...req.query, identrenador: Number(identrenador) }
    const list = await service.getAllAsyncWithFilters(filtros)
    res.status(StatusCodes.OK).json(list)
  } catch (error) {
    res.status(error.status || StatusCodes.INTERNAL_SERVER_ERROR).json({ error: error.message })
  }
})

// POST /api/entrenamientos — Entrenadores, o clubes asignando a uno de sus entrenadores vinculados
router.post('/', verificarToken, requiereRol('entrenador', 'club'), upload.single('imagen'), async (req, res) => {
  try {
    const direccion = (req.body.direccion === '' || req.body.direccion === undefined || req.body.direccion === null)
      ? (req.body.direccion ?? null)
      : req.body.direccion

    const latitud = (req.body.latitud === '' || req.body.latitud === undefined || req.body.latitud === null)
      ? (req.body.latitud ?? null)
      : Number(req.body.latitud)

    const longitud = (req.body.longitud === '' || req.body.longitud === undefined || req.body.longitud === null)
      ? (req.body.longitud ?? null)
      : Number(req.body.longitud)

    const payload = {
      ...req.body,
      direccion: direccion === '' ? null : direccion,
      latitud: latitud === '' ? null : latitud,
      longitud: longitud === '' ? null : longitud
    }

    // Si viene una lista de turnos (batch / recurrencia), procesar con crearLoteEntrenamientos
    if (payload.turnos) {
      const lote = await service.crearLoteEntrenamientos(payload, req.file, req.usuario.idusuario, req.usuario.tipousuario)
      return res.status(StatusCodes.CREATED).json(lote)
    }

    const ent = await service.crearEntrenamiento(payload, req.file, req.usuario.idusuario, req.usuario.tipousuario)
    res.status(StatusCodes.CREATED).json(ent)
  } catch (error) {
    res.status(error.status || StatusCodes.INTERNAL_SERVER_ERROR).json({ error: error.message })
  }
})

// ── Lista de espera (/api/entrenamientos/:id/lista-espera) — solo jugadores ──
const listaEspera = new ListaEsperaService('entrenamiento')
const handlerListaEspera = (accion) => async (req, res) => {
  try {
    const result = await listaEspera[accion](req.params.id, req.usuario.idusuario)
    res.status(accion === 'anotarse' ? StatusCodes.CREATED : StatusCodes.OK).json(result)
  } catch (error) {
    res.status(error.status || StatusCodes.INTERNAL_SERVER_ERROR).json({ error: error.message })
  }
}
router.post('/:id/lista-espera', verificarToken, requiereRol('jugador'), handlerListaEspera('anotarse'))
router.delete('/:id/lista-espera', verificarToken, requiereRol('jugador'), handlerListaEspera('salir'))
router.get('/:id/lista-espera/posicion', verificarToken, requiereRol('jugador'), handlerListaEspera('obtenerPosicion'))

// GET /api/entrenamientos/:id
router.get('/:id', async (req, res) => {
  try {
    const ent = await service.getByIdAsync(req.params.id)
    res.status(StatusCodes.OK).json(ent)
  } catch (error) {
    res.status(error.status || StatusCodes.INTERNAL_SERVER_ERROR).json({ error: error.message })
  }
})

// PUT /api/entrenamientos/:id — Editar un entrenamiento
router.put('/:id', verificarToken, requiereRol('entrenador'), upload.single('imagen'), async (req, res) => {
  try {
    const idEntrenamiento = Number(req.params.id)
    if (isNaN(idEntrenamiento) || idEntrenamiento <= 0) {
      return res.status(StatusCodes.BAD_REQUEST).json({ error: 'ID inválido' })
    }

    const direccion = (req.body.direccion === '' || req.body.direccion === undefined || req.body.direccion === null)
      ? (req.body.direccion ?? null)
      : req.body.direccion

    const latitud = (req.body.latitud === '' || req.body.latitud === undefined || req.body.latitud === null)
      ? (req.body.latitud ?? null)
      : Number(req.body.latitud)

    const longitud = (req.body.longitud === '' || req.body.longitud === undefined || req.body.longitud === null)
      ? (req.body.longitud ?? null)
      : Number(req.body.longitud)

    const payload = {
      ...req.body,
      ...(direccion !== undefined && { direccion: direccion === '' ? null : direccion }),
      ...(latitud !== undefined && { latitud: latitud === '' ? null : latitud }),
      ...(longitud !== undefined && { longitud: longitud === '' ? null : longitud }),
    }

    const ent = await service.editarEntrenamiento(idEntrenamiento, payload, req.file, req.usuario.idusuario)
    res.status(StatusCodes.OK).json(ent)
  } catch (error) {
    res.status(error.status || StatusCodes.INTERNAL_SERVER_ERROR).json({ error: error.message })
  }
})

// POST /api/entrenamientos/:id/invitar — club o entrenador dueño invita a un deportista
router.post('/:id/invitar', verificarToken, requiereRol('club', 'entrenador'), async (req, res) => {
  try {
    await moderacionService.invitarAEvento('entrenamiento', req.params.id, req.body.idusuario, req.usuario)
    res.status(StatusCodes.OK).json({ mensaje: 'Invitación enviada' })
  } catch (error) {
    res.status(error.status || StatusCodes.INTERNAL_SERVER_ERROR).json({ error: error.message })
  }
})

// DELETE /api/entrenamientos/:id — dueño del recurso o administrador
router.delete('/:id', verificarToken, async (req, res) => {
  try {
    await moderacionService.eliminarEntrenamiento(req.params.id, req.usuario)
    res.status(StatusCodes.NO_CONTENT).send()
  } catch (error) {
    res.status(error.status || StatusCodes.INTERNAL_SERVER_ERROR).json({ error: error.message })
  }
})

export default router