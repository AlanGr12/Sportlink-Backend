import supabase from '../configs/supabase-config.js'

export default class SedesRepository {
  async getByUsuarioAsync(idusuario) {
    const { data, error } = await supabase
      .from('sedes_frecuentes')
      .select('*')
      .eq('idusuario', idusuario)
      .order('createdat', { ascending: false })

    if (error) throw new Error(error.message)
    return data || []
  }

  async crearAsync({ idusuario, alias, direccion, ubicacion, latitud, longitud }) {
    const { data, error } = await supabase
      .from('sedes_frecuentes')
      .insert([{
        idusuario,
        alias: alias.trim(),
        direccion: direccion.trim(),
        ubicacion: ubicacion ? ubicacion.trim() : null,
        latitud: latitud ? Number(latitud) : null,
        longitud: longitud ? Number(longitud) : null,
      }])
      .select()
      .single()

    if (error) throw new Error(error.message)
    return data
  }

  async eliminarAsync(idsede, idusuario) {
    const { error } = await supabase
      .from('sedes_frecuentes')
      .delete()
      .eq('idsede', idsede)
      .eq('idusuario', idusuario)

    if (error) throw new Error(error.message)
    return true
  }
}
