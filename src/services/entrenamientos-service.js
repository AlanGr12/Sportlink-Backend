import EntrenamientosRepository from '../repositories/entrenamientos-repository.js'
import { verificarDeporteAutorizado } from '../utils/validaciones-actividad.js'
import EntrenadoresRepository from '../repositories/entrenadores-repository.js'
import CalendarioEventosService from './calendarioeventos-service.js'
import chatRepository from '../repositories/chat-repository.js'
import eventos from './notificaciones-eventos-service.js'
import VinculacionesRepository from '../repositories/vinculaciones-repository.js'
import moderacionRepository from '../repositories/moderacion-repository.js'
import { randomUUID } from 'crypto'

export const MAX_TITULO_ENTRENAMIENTO = 45

const validarTitulo = (titulo) => {
  const limpio = String(titulo ?? '').trim()
  if (!limpio) throw { status: 400, message: 'El título es obligatorio' }
  if (limpio.length > MAX_TITULO_ENTRENAMIENTO) {
    throw { status: 400, message: `El título no puede superar los ${MAX_TITULO_ENTRENAMIENTO} caracteres` }
  }
}

class EntrenamientosService {
  constructor() {
    this.repository = new EntrenamientosRepository()
    this.entrenadoresRepo = new EntrenadoresRepository()
    this.calendarioService = new CalendarioEventosService()
    this.vinculacionesRepo = new VinculacionesRepository()
  }

  async getAllAsync() {
    return await this.repository.getAllAsync()
  }

  async getEntrenamientosAsync() {
    return await this.getAllAsync()
  }

  async getAllAsyncWithFilters(query) {
    const filters = {}

    if (query.iddeporte) filters.iddeporte = Number(query.iddeporte)
    if (query.identrenador) filters.identrenador = Number(query.identrenador)
    if (query.id_club) filters.id_club = Number(query.id_club)

    if (typeof query.estado !== 'undefined') {
      if (query.estado === 'true' || query.estado === 'false') {
        filters.estado = query.estado === 'true'
      } else if (typeof query.estado === 'boolean') {
        filters.estado = query.estado
      } else {
        throw { status: 400, message: 'El estado debe ser true o false' }
      }
    }

    if (query.fechaFrom) filters.fechaFrom = query.fechaFrom
    if (query.fechaTo) filters.fechaTo = query.fechaTo
    if (query.titulo) filters.titulo = query.titulo
    if (query.ubicacion) filters.ubicacion = query.ubicacion

    return await this.repository.getAllAsyncWithFilters(filters)
  }

  async getByIdAsync(id) {
    const ent = await this.repository.getByIdAsync(id)
    if (!ent) throw { status: 404, message: `No se encontró el entrenamiento con id ${id}` }
    return ent
  }

  async getEntrenamientoByIdAsync(id) {
    return await this.getByIdAsync(id)
  }

  async crearEntrenamiento(data, archivo, idusuario, tipousuario) {
    let {
      iddeporte,
      identrenador,
      precio,
      cantidad,
      titulo,
      imagen,
      ubicacion,
      fechaentr,
      horainicio,
      horafin,
      estado,
      descripcion,
      genero,
      nivel,
      direccion,
      latitud,
      longitud
    } = data || {}

    // ── Quién publica: el entrenador (se resuelve por token) o un club con un entrenador vinculado ──
    let idClub = null
    let clubCreador = null
    if (String(tipousuario).toLowerCase() === 'club') {
      clubCreador = await this.vinculacionesRepo.getClubPorUsuarioAsync(idusuario)
      if (!clubCreador) throw { status: 403, message: 'Tu cuenta no tiene un club asociado.' }
      if (!identrenador) throw { status: 400, message: 'Elegí el entrenador de tu club que dará el entrenamiento.' }
      const vinculo = await this.vinculacionesRepo.getAceptadaAsync(clubCreador.idclub, Number(identrenador))
      if (!vinculo) throw { status: 403, message: 'Ese entrenador no está vinculado a tu club.' }
      idClub = clubCreador.idclub
    } else {
      const entrenadorCreador = await this.vinculacionesRepo.getEntrenadorPorUsuarioAsync(idusuario)
      if (!entrenadorCreador) throw { status: 403, message: 'Tu cuenta no tiene un perfil de entrenador.' }
      identrenador = entrenadorCreador.identrenador
      // Si el entrenador pertenece a un club, el entrenamiento queda respaldado por ese club
      const vinculo = await this.vinculacionesRepo.getAceptadaDeEntrenadorAsync(identrenador)
      idClub = vinculo?.id_club ?? null
    }

    if (!iddeporte) throw { status: 400, message: 'El deporte es obligatorio' }
    if (!identrenador) throw { status: 400, message: 'El entrenador es obligatorio' }
    if (precio == null) throw { status: 400, message: 'El precio es obligatorio' }
    if (cantidad == null) throw { status: 400, message: 'La cantidad es obligatoria' }
    validarTitulo(titulo)
    if (!ubicacion) throw { status: 400, message: 'La ubicación es obligatoria' }
    if (!fechaentr) throw { status: 400, message: 'La fecha es obligatoria' }
    if (estado == null) throw { status: 400, message: 'El estado es obligatorio' }
    if (!descripcion) throw { status: 400, message: 'La descripción es obligatoria' }
    if (!genero) throw { status: 400, message: 'El género es obligatorio' }
    if (!nivel) throw { status: 400, message: 'El nivel es obligatorio' }

    // Validar que la fecha no sea anterior a la fecha actual (no permitir fechas pasadas)
    const d = new Date()
    const hoy = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const fechaEntrLimpia = String(fechaentr).substring(0, 10)
    if (fechaEntrLimpia < hoy) {
      throw { status: 400, message: 'La fecha del entrenamiento no puede ser anterior a la fecha actual' }
    }

    // validar y convertir estado: aceptar booleano o 'true'/'false' strings
    if (typeof estado !== 'boolean') {
      const s = String(estado).toLowerCase()
      if (s !== 'true' && s !== 'false') throw { status: 400, message: 'El estado debe ser true o false' }
    }
    const estadoBool = typeof estado === 'boolean' ? estado : String(estado).toLowerCase() === 'true'

    // Solo deportes que el entrenador seleccionó en su perfil
    verificarDeporteAutorizado(iddeporte, await this.entrenadoresRepo.getIdsDeportesAsync(Number(identrenador)), 'entrenador')

    let imagenUrl = imagen
    if (archivo) {
      imagenUrl = await this.repository.subirImagenEntrenamientoAsync(archivo)
    }

    if (!imagenUrl) throw { status: 400, message: 'La imagen es obligatoria' }

    const dir = (direccion !== undefined && direccion !== null && direccion !== '') ? direccion : null
    const lat = (latitud !== undefined && latitud !== null && latitud !== '') ? Number(latitud) : (latitud ?? null)
    const lng = (longitud !== undefined && longitud !== null && longitud !== '') ? Number(longitud) : (longitud ?? null)

    const entrenamiento = await this.repository.crearEntrenamiento(
      iddeporte,
      identrenador,
      precio,
      cantidad,
      titulo,
      imagenUrl,
      ubicacion,
      fechaentr,
      horainicio,
      horafin,
      estadoBool,
      descripcion,
      genero,
      nivel,
      dir,
      lat,
      lng,
      idClub,
      data.id_serie ?? null,
      data.nro_sesion ?? null
    )

    // Intentar crear evento en el calendario del entrenador (no interrumpe si falla)
    try {
      const entrenador = await this.entrenadoresRepo.getByIdAsync(Number(identrenador))
      if (entrenador) {
        await this.calendarioService.crearEvento({
          idusuario:       entrenador.idusuario,
          tipo:            'ENTRENAMIENTO',
          fecha:           fechaentr,
          horainicio:      horainicio || null,
          horafin:         horafin || null,
          idprueba:        null,
          identrenamiento: entrenamiento.identrenamientos,
          idinscripcionempleo: null,
          titulo:          titulo,
          descripcion:     descripcion
        })
      }
    } catch (evtErr) {
      console.error('Error creando evento de calendario para entrenamiento:', evtErr.message || evtErr)
    }

    // Crear grupo de chat para el entrenamiento (no interrumpe si falla)
    try {
      const idusuarioAdmin = idusuario ? Number(idusuario) : null
      
      const entrenador = await this.entrenadoresRepo.getByIdAsync(Number(identrenador))
      // Si publica el club, el entrenador asignado también participa del grupo
      const participantes = new Set(idusuarioAdmin ? [idusuarioAdmin] : [])
      if (clubCreador && entrenador?.idusuario) participantes.add(Number(entrenador.idusuario))
      const nombreEntrenador = entrenador ? `${entrenador.nombre} ${entrenador.apellido}`.trim() : 'Entrenador'

      await chatRepository.crearConversacionRPC(
        'GRUPAL',
        `${nombreEntrenador} - Entrenamiento`,
        null,
        null,
        entrenamiento.identrenamientos,  // PK del entrenamiento recien creado
        null,
        [...participantes],
        idusuarioAdmin
      )
    } catch (errChat) {
      console.error('[entrenamientos-service] Error creando grupo de chat para entrenamiento:', errChat.message)
    }

    // Avisar a los deportistas que siguen al entrenador (no bloquea)
    eventos.nuevaActividad('entrenamiento', entrenamiento.identrenamientos)

    return entrenamiento
  }

  /**
   * crearLoteEntrenamientos
   * Crea múltiples entrenamientos (turnos o semanas recurrentes) compartiendo la misma imagen y configuración base.
   */
  async crearLoteEntrenamientos(data, archivo, idusuario, tipousuario) {
    const { turnos, ...baseData } = data || {}
    let listaTurnos = []
    if (typeof turnos === 'string') {
      try {
        listaTurnos = JSON.parse(turnos)
      } catch {
        listaTurnos = []
      }
    } else if (Array.isArray(turnos)) {
      listaTurnos = turnos
    }

    if (!listaTurnos || listaTurnos.length === 0) {
      throw { status: 400, message: 'Se debe proporcionar al menos un turno o fecha para crear en lote.' }
    }

    // Subir la imagen una sola vez
    let imagenUrl = baseData.imagen
    if (archivo) {
      imagenUrl = await this.repository.subirImagenEntrenamientoAsync(archivo)
    }

    if (!imagenUrl) throw { status: 400, message: 'La imagen es obligatoria' }

    const idSerie = listaTurnos.length > 1 ? randomUUID() : null
    const creados = []

    for (let i = 0; i < listaTurnos.length; i++) {
      const t = listaTurnos[i]
      const payloadTurno = {
        ...baseData,
        imagen: imagenUrl,
        fechaentr: t.fechaentr || baseData.fechaentr,
        horainicio: t.horainicio || baseData.horainicio,
        horafin: t.horafin || baseData.horafin,
        cantidad: t.cantidad != null ? Number(t.cantidad) : (baseData.cantidad != null ? Number(baseData.cantidad) : 1),
        id_serie: idSerie,
        nro_sesion: i + 1
      }

      const nuevo = await this.crearEntrenamiento(payloadTurno, null, idusuario, tipousuario)
      creados.push(nuevo)
    }

    return { id_serie: idSerie, total: creados.length, entrenamientos: creados }
  }

  async crearEntrenamientoAsync(data, archivo, idusuario, tipousuario) {
    return await this.crearEntrenamiento(data, archivo, idusuario, tipousuario)
  }

  async insertarAsync(data, archivo, idusuario, tipousuario) {
    return await this.crearEntrenamiento(data, archivo, idusuario, tipousuario)
  }

  async editarEntrenamiento(id, data, archivo, idusuario) {
    const {
      iddeporte, identrenador, precio, cantidad, titulo, imagen,
      ubicacion, fechaentr, horainicio, horafin, estado, descripcion,
      genero, nivel, direccion, latitud, longitud
    } = data || {}

    // Solo el entrenador dueño puede editar el entrenamiento
    const duenio = await moderacionRepository.getDuenioEntrenamientoAsync(id)
    if (duenio === undefined) throw { status: 404, message: `No se encontró el entrenamiento con id ${id}` }
    if (Number(duenio) !== Number(idusuario)) {
      throw { status: 403, message: 'No tenés permiso para editar este entrenamiento' }
    }

    if (titulo !== undefined) validarTitulo(titulo)

    if (fechaentr) {
      const d = new Date()
      const hoy = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const fechaEntrLimpia = String(fechaentr).substring(0, 10)
      if (fechaEntrLimpia < hoy) {
        throw { status: 400, message: 'La fecha del entrenamiento no puede ser anterior a la fecha actual' }
      }
    }

    // Si cambia el deporte, debe seguir siendo uno de los del entrenador
    if (iddeporte) {
      const actual = await this.repository.getByIdAsync(id)
      if (actual && Number(actual.iddeporte) !== Number(iddeporte)) {
        const entrenador = identrenador ? Number(identrenador) : Number(actual.identrenador)
        verificarDeporteAutorizado(iddeporte, await this.entrenadoresRepo.getIdsDeportesAsync(entrenador), 'entrenador')
      }
    }

    let estadoBool = undefined
    if (estado !== undefined) {
      if (typeof estado !== 'boolean') {
        const s = String(estado).toLowerCase()
        if (s !== 'true' && s !== 'false') throw { status: 400, message: 'El estado debe ser true o false' }
      }
      estadoBool = typeof estado === 'boolean' ? estado : String(estado).toLowerCase() === 'true'
    }

    let imagenUrl = imagen
    if (archivo) {
      imagenUrl = await this.repository.subirImagenEntrenamientoAsync(archivo)
    }

    const updates = {
      iddeporte: iddeporte ? Number(iddeporte) : undefined,
      identrenador: identrenador ? Number(identrenador) : undefined,
      precio: precio ? Number(precio) : undefined,
      cantidad: cantidad ? Number(cantidad) : undefined,
      titulo,
      imagen: imagenUrl,
      ubicacion,
      fechaentr,
      horainicio,
      horafin,
      estado: estadoBool,
      descripcion,
      genero,
      nivel,
      ...(direccion !== undefined && {
        direccion: (direccion !== '' && direccion !== null) ? direccion : null
      }),
      ...(latitud !== undefined && {
        latitud: (latitud !== '' && latitud !== null) ? Number(latitud) : null
      }),
      ...(longitud !== undefined && {
        longitud: (longitud !== '' && longitud !== null) ? Number(longitud) : null
      })
    }

    const entrenamiento = await this.repository.editarEntrenamiento(id, updates)
    if (!entrenamiento) throw { status: 404, message: `No se pudo editar el entrenamiento ${id}` }

    return entrenamiento
  }

  async editarEntrenamientoAsync(id, data, archivo, idusuario) {
    return await this.editarEntrenamiento(id, data, archivo, idusuario)
  }

  async actualizarEntrenamientoAsync(id, data, archivo, idusuario) {
    return await this.editarEntrenamiento(id, data, archivo, idusuario)
  }
}

export default EntrenamientosService
