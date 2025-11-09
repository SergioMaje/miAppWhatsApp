import express from 'express';
import mongoose from 'mongoose'; // Necesario para mongoose.Types.ObjectId
import cors from 'cors';
import twilio from 'twilio';

const app = express();
const PORT = 5000;
const HOST = '0.0.0.0';

// --- CONFIGURACIÓN DE TWILIO ---
// IMPORTANTE: Las credenciales deben estar definidas en el archivo .env
const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken = process.env.TWILIO_AUTH_TOKEN;
const twilioNumber = process.env.TWILIO_WHATSAPP_NUMBER;

const twilioClient = twilio(accountSid, authToken); 

// --- CONFIGURACIÓN DE SEGURIDAD PARA N8N ---
const N8N_API_KEY = process.env.APY_KEY_N8N;

const authenticateN8N = (req, res, next) => {
    // Busca el token en el encabezado 'x-api-key'
    const apiKey = req.header('x-api-key'); 
    
    if (!apiKey || apiKey !== N8N_API_KEY) {
        return res.status(401).json({ error: 'Acceso denegado. Clave de API inválida.' });
    }
    next();
};

// ¡IMPORTANTE! La URI de MongoDB debe estar en el archivo .env
const MONGO_URI = process.env.MONGO_URI;

// --- 1. CONEXIÓN A MONGODB ---
mongoose.connect(MONGO_URI)
    .then(() => console.log('✅ Conexión a MongoDB exitosa.'))
    .catch(err => console.error('❌ Error de conexión a MongoDB:', err));

// --- 2. DEFINICIÓN DEL MODELO (ESQUEMA) ---
const mensajeProgramadoSchema = new mongoose.Schema({
    nombre: { 
        type: String,
        required: true
    },
    phoneNumber: { 
        type: String, 
        required: true
    },
    message: {
        type: String, 
        required: true
    },
    sendAt: { 
        type: Date,
        required: true
    },
    wasSent: {
        type: Boolean,
        default: false
    },
    fechaCreacion: {
        type: Date,
        default: Date.now
    }
});

const MensajeProgramado = mongoose.model('MensajeProgramado', mensajeProgramadoSchema);

// --- 3. MIDDLEWARES DE EXPRESS ---
app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS', 'PUT'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key']
}));
app.use(express.json());
app.use(express.static('public')); 

// --- 4. RUTAS DE LA API ---

// POST: Crear nuevo mensaje programado
app.post('/api/messages', async (req, res) => {
    const { name, phoneNumber, message, sendAt } = req.body; 

    if (!name || !phoneNumber || !message || !sendAt) {
        return res.status(400).json({ error: 'Faltan campos obligatorios en la solicitud.' });
    }

    const nuevoMensaje = new MensajeProgramado({
        nombre: name,
        phoneNumber,
        message,
        sendAt: new Date(sendAt)
    });

    try {
        await nuevoMensaje.save();
        console.log(`✅ Mensaje programado para ${name} el ${sendAt}`);
        
        res.status(201).json({ 
            message: 'Mensaje programado y guardado con éxito.', 
            data: nuevoMensaje 
        });
    } catch (error) {
        console.error('Error al guardar en BD:', error);
        res.status(500).json({ error: 'Error interno del servidor al guardar los datos.' });
    }
});

// GET: Obtener todos los mensajes
app.get('/api/messages', async (req, res) => {
    try {
        const mensajes = await MensajeProgramado.find().sort({ sendAt: 1 });
        res.json(mensajes);
    } catch (error) {
        console.error('Error al obtener los mensajes:', error);
        res.status(500).json({ error: 'Error al cargar los mensajes.' });
    }
});

// GET: Obtener mensajes pendientes (Llamado por n8n)
app.get('/api/messages/pending', authenticateN8N, async (req, res) => {
    try {
        const now = new Date();
        const mensajesPendientes = await MensajeProgramado.find({
            sendAt: { $lte: now },
            wasSent: false
        }).sort({ sendAt: 1 });

        res.json(mensajesPendientes);
    } catch (error) {
        console.error('Error al obtener mensajes pendientes:', error);
        res.status(500).json({ error: 'Error al cargar mensajes pendientes' });
    }
});


// --- RUTA DE AUTOMATIZACIÓN (Llamada por n8n para ENVIAR y MARCAR) ---
app.post('/api/messages/send', authenticateN8N, async (req, res) => {
    const { _id, nombre, phoneNumber, message } = req.body;

    if (!_id || !phoneNumber || !message || !nombre) {
        return res.status(400).json({ error: 'Faltan datos esenciales (ID, nombre, número, o mensaje) para el envío.' });
    }

    // CORRECCIÓN 1: Formato de número de Colombia (asumiendo 10 dígitos sin +57)
    const targetPhoneNumber = `whatsapp:+57${phoneNumber}`; 
    
    try {
        // 1. Enviar mensaje usando Twilio
        const result = await twilioClient.messages.create({
            from: twilioNumber,
            to: targetPhoneNumber,
            body: `Hola ${nombre}, ${message}` // Personalización del mensaje
        });

        // 🛑 CORRECCIÓN 2: Convertir el _id a ObjectId para una búsqueda precisa en Mongoose
        const objectId = new mongoose.Types.ObjectId(_id); 

        // 2. Si el envío a Twilio es exitoso, marcar como enviado en MongoDB
        const mensajeActualizado = await MensajeProgramado.findByIdAndUpdate(
            objectId, // <-- Usamos el ID convertido
            { wasSent: true },
            { new: true }
        );

        if (!mensajeActualizado) {
            console.warn(`Mensaje enviado a Twilio (SID: ${result.sid}), pero el ID ${_id} no fue encontrado para actualizar.`);
            // No devolvemos 500, ya que el mensaje fue enviado.
            return res.status(404).json({ warning: 'Mensaje enviado, pero no encontrado en BD para marcar como enviado.' });
        }

        console.log(`✅ Mensaje enviado y marcado como enviado: ${nombre}`);
        res.json({ 
            message: 'Mensaje procesado y enviado con Twilio.', 
            twilioSID: result.sid 
        });

    } catch (error) {
        console.error('❌ Error durante el envío o la actualización:', error);
        // Devolvemos 500 para que n8n registre el fallo si el envío falló
        res.status(500).json({ 
            error: 'Fallo al enviar el mensaje vía Twilio.',
            details: error.message 
        });
    }
});

// DELETE: Eliminar un mensaje por ID
app.delete('/api/messages/:id', async (req, res) => {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({ error: 'ID inválido' });
    }

    try {
        const mensajeEliminado = await MensajeProgramado.findByIdAndDelete(id);
        
        if (!mensajeEliminado) {
            return res.status(404).json({ error: 'Mensaje no encontrado' });
        }

        console.log(`🗑️ Mensaje eliminado: ${mensajeEliminado.nombre}`);
        res.json({ message: 'Mensaje eliminado correctamente', data: mensajeEliminado });
    } catch (error) {
        console.error('Error al eliminar mensaje:', error);
        res.status(500).json({ error: 'Error al eliminar el mensaje' });
    }
});


// --- 5. INICIO DEL SERVIDOR ---
app.listen(PORT, () => {
    console.log(`🚀 Servidor escuchando en http://localhost:${PORT}`);
    console.log(`📊 Base de datos: ${MONGO_URI}`);
    console.log(`⏰ Twilio Scheduler activo`);
});