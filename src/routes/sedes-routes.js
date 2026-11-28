import { Router } from 'express'
import { StatusCodes } from 'http-status-codes'
import { verificarToken } from '../middlewares/auth-middleware.js'
import SedesRepository from '../repositories/sedes-repository.js'

const router = Router()
const repo = new SedesRepository()

// GET /api/sedes — Trae las sedes habituales del usuario autenticado
router.get('/', verificarToken, async (req, res) => {
  try {
    const sedes = await repo.getByUsuarioAsync(req.usuario.idusuario)
    res.status(StatusCodes.OK).json(sedes)
  } catch (error) {
    res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({ error: error.message })
  }
})

// POST /api/sedes — Guarda una sede frecuente
router.post('/', verificarToken, async (req, res) => {
  try {
    const { alias, direccion, ubicacion, latitud, longitud } = req.body || {}
    if (!alias || !direccion) {
      return res.status(StatusCodes.BAD_REQUEST).json({ error: 'El alias y la dirección son obligatorios' })
    }
    const nueva = await repo.crearAsync({
      idusuario: req.usuario.idusuario,
      alias,
      direccion,
      ubicacion,
      latitud,
      longitud
    })
    res.status(StatusCodes.CREATED).json(nueva)
  } catch (error) {
    res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({ error: error.message })
  }
})

// DELETE /api/sedes/:id — Elimina una sede frecuente
router.delete('/:id', verificarToken, async (req, res) => {
  try {
    await repo.eliminarAsync(req.params.id, req.usuario.idusuario)
    res.status(StatusCodes.OK).json({ ok: true })
  } catch (error) {
    res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({ error: error.message })
  }
})

export default router
