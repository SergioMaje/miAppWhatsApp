let allMessages = []; // Variable global para almacenar todos los mensajes

const API_URL = "http://localhost:5000/api"; // Asegúrate de que el puerto sea el correcto

// Función para inicializar el campo de fecha y hora
function initDateInput() {
    const now = new Date();
    // Ajuste de zona horaria para que el input muestre la hora correcta
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset()); 
    document.getElementById("sendAt").min = now.toISOString().slice(0, 16);
}

// Función para mostrar alertas (tanto éxito como error de conexión/servidor)
function showAlert(message, type) {
    const alert = document.getElementById("alert");
    alert.textContent = message;
    alert.className = `alert ${type}`;
    alert.style.display = "block";

    setTimeout(() => {
        alert.style.display = "none";
    }, 5000);
}

// Enviar formulario (SOLUCIÓN: Lógica de guardado limpia y correcta)
function initForm() {
    const form = document.getElementById("msgForm");
    const submitBtn = document.getElementById("submitBtn");

    form.addEventListener("submit", async (e) => {
        e.preventDefault();

        submitBtn.disabled = true;
        submitBtn.textContent = "Guardando...";

        const data = {
            name: document.getElementById("name").value.trim(),
            phoneNumber: document.getElementById("phone").value.trim(),
            message: document.getElementById("msg").value.trim(),
            sendAt: document.getElementById("sendAt").value,
        };

        try {
            const response = await fetch(`${API_URL}/messages`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data),
            });

            if (response.ok) {
                showAlert("✅ Mensaje programado correctamente", "success");
                form.reset();
                cargarMensajes(); // Recargar la lista completa después de guardar
            } else {
                const error = await response.json();
                showAlert(`❌ Error: ${error.error || 'No se pudo guardar'}`, "error");
            }

        } catch (error) {
            console.error("Error:", error);
            // Este catch se ejecuta solo si la red falla o el servidor no responde (Error de Conexión)
            showAlert("❌ Error de conexión con el servidor", "error");
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = "Guardar mensaje";
        }
    });
}

// FUNCIÓN DE RENDERIZADO (SOLUCIÓN: Corregido a msg.name y separado de la carga)
function renderMessages(mensajes) {
    const container = document.getElementById("messagesList");

    if (!mensajes || mensajes.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <p>No hay mensajes programados ${mensajes === allMessages ? 'aún' : 'que coincidan con la búsqueda'}</p>
            </div>
        `;
        return;
    }

    container.innerHTML = mensajes.map(msg => {
        const fechaEnvio = new Date(msg.sendAt);
        const isPast = fechaEnvio < new Date();
        
        return `
            <div class="message-card ${msg.wasSent ? 'sent' : ''}">
                <div class="message-header">
                    <span class="message-name">${msg.nombre}</span> 
                    <span class="badge ${msg.wasSent ? 'enviado' : 'pendiente'}">
                        ${msg.wasSent ? 'Enviado' : 'Pendiente'}
                    </span>
                </div>
                <div class="message-phone">📞 ${msg.phoneNumber}</div>
                <div class="message-text">${msg.message}</div>
                <div class="message-date">
                    🕐 ${fechaEnvio.toLocaleString('es-CO', {
                        dateStyle: 'short',
                        timeStyle: 'short'
                    })}
                    ${isPast && !msg.wasSent ? ' - ⚠️ Fecha pasada' : ''}
                </div>
                ${!msg.wasSent ? `
                    <button class="btn-delete" data-id="${msg._id}">
                        Eliminar
                    </button>
                ` : ''}
            </div>
        `;
    }).join('');
}

// Cargar mensajes (Modificado para almacenar la lista global y llamar al renderizado)
async function cargarMensajes() {
    const container = document.getElementById("messagesList");
    
    try {
        const response = await fetch(`${API_URL}/messages`);
        const mensajes = await response.json();

        // Almacenar la lista completa en la variable global para el filtrado
        allMessages = mensajes; 
        
        // Llamar a la función de renderizado para mostrar la lista
        renderMessages(allMessages); 

    } catch (error) {
        console.error("Error al cargar mensajes:", error);
        container.innerHTML = `
            <div class="empty-state">
                <p>❌ Error al cargar los mensajes</p>
            </div>
        `;
    }
}

// Eliminar mensaje con event delegation
function initDeleteHandler() {
    document.addEventListener('click', async (e) => {
        if (e.target.classList.contains('btn-delete')) {
            const id = e.target.getAttribute('data-id');
            
            if (!confirm("¿Estás seguro de eliminar este mensaje?")) {
                return;
            }

            e.target.disabled = true;
            e.target.textContent = "Eliminando...";

            try {
                const response = await fetch(`${API_URL}/messages/${id}`, {
                    method: "DELETE",
                });

                if (response.ok) {
                    showAlert("✅ Mensaje eliminado", "success");
                    cargarMensajes();
                } else {
                    const error = await response.json();
                    showAlert(`❌ Error: ${error.error || 'No se pudo eliminar'}`, "error");
                    e.target.disabled = false;
                    e.target.textContent = "Eliminar";
                }
            } catch (error) {
                console.error("Error:", error);
                showAlert("❌ Error de conexión", "error");
                e.target.disabled = false;
                e.target.textContent = "Eliminar";
            }
        }
    });
}

// FUNCIÓN DE FILTRADO (Buscador)


function filterMessages() {
    const searchTerm = document.getElementById('search-input').value.toLowerCase().trim();
    
    // Si el campo de búsqueda está vacío, simplemente renderizamos la lista completa
    if (searchTerm === '') {
        renderMessages(allMessages);
        return;
    }

    // 1. Filtrar: Obtener solo los mensajes que contienen el término de búsqueda
    const filteredList = allMessages.filter(message => {
        // Usamos el campo correcto: 'nombre' (ya que tu backend lo llama así)
        return message.nombre.toLowerCase().includes(searchTerm);
    });

    // 2. Clasificar por Relevancia: Poner los que EMPIEZAN con el término primero
    filteredList.sort((a, b) => {
        const nameA = a.nombre.toLowerCase();
        const nameB = b.nombre.toLowerCase();

        // 2a. Relevancia para A (devuelve true si A empieza con el término)
        const aStarts = nameA.startsWith(searchTerm); 
        // 2b. Relevancia para B (devuelve true si B empieza con el término)
        const bStarts = nameB.startsWith(searchTerm);

        if (aStarts && !bStarts) {
            return -1; // A va primero (A empieza, B no)
        }
        if (!aStarts && bStarts) {
            return 1; // B va primero (B empieza, A no)
        }
        
        // 2c. Si ambos o ninguno empiezan con el término, clasificar alfabéticamente
        if (nameA < nameB) {
            return -1;
        }
        if (nameA > nameB) {
            return 1;
        }
        return 0; // Se consideran iguales
    });

    // 3. Volver a dibujar la lista con los resultados clasificados
    renderMessages(filteredList);
}

// Inicializar la aplicación cuando el DOM esté listo
document.addEventListener('DOMContentLoaded', () => {
    initDateInput();
    initForm();
    initDeleteHandler();
    cargarMensajes(); // Cargar mensajes al iniciar la página
});