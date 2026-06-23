// PDVSA GAS COMUNAL - Parroquia El Valle - Lógica Principal

// --- CONSTANTES DE PRECIO ---
const PRECIOS = {
    '10kg': 20.00,  // Bs.
    '18kg': 20.00,  // Bs.
    '43kg': 40.00  // Bs.
};

// --- ESTADO INICIAL / PERSISTENCIA ---
let AppState = {
    administradores: [], // { cedula, nombre, telefono }
    vendedores: [], // { cedula, nombre, telefono, sector, direccion, lat, lng, aprobado }
    usuariosAutorizados: [], // { cedula, sector } (Cargado por vendedor)
    usuarios: [], // { cedula, nombre, telefono, sector, direccion, cargaFamiliar: [] }
    compras: [], // { id, cedulaUsuario, sector, detalle: { '10kg': N, '18kg': N, '43kg': N }, montoTotal, metodoPago, referencia, fechaSimulada }
    currentUser: null,
    currentSeller: null,
    currentAdmin: null,
    // Simulación de fecha actual (Por defecto, Domingo 12:00 PM)
    simTime: {
        diaSemana: 'Domingo', // Lunes, Martes, Miercoles, Jueves, Viernes, Sabado, Domingo
        hora: 12,
        minutos: 0
    }
};

// Cargar estado previo de localStorage si existe
// Cargar estado previo de localStorage si existe
function loadState() {
    const saved = localStorage.getItem('APP_GAS_STATE_V1');
    if (saved) {
        try {
            const dbState = JSON.parse(saved);
            AppState.administradores = dbState.administradores || [];
            AppState.vendedores = dbState.vendedores || [];
            AppState.vendedoresAutorizados = dbState.vendedoresAutorizados || [];
            AppState.usuariosAutorizados = dbState.usuariosAutorizados || [];
            AppState.usuarios = dbState.usuarios || [];
            AppState.compras = dbState.compras || [];
            AppState.simTime = dbState.simTime || AppState.simTime;
        } catch (e) {
            console.error("Error al cargar estado:", e);
        }
    }
    
    // Cargar sesión de sessionStorage (específica de esta pestaña)
    const sessionUser = sessionStorage.getItem('CURRENT_USER');
    const sessionSeller = sessionStorage.getItem('CURRENT_SELLER');
    const sessionAdmin = sessionStorage.getItem('CURRENT_ADMIN');
    
    AppState.currentUser = sessionUser ? JSON.parse(sessionUser) : null;
    AppState.currentSeller = sessionSeller ? JSON.parse(sessionSeller) : null;
    AppState.currentAdmin = sessionAdmin ? JSON.parse(sessionAdmin) : null;
    
    // Inyectar datos semilla si está completamente vacío para facilitar la prueba
    if (!AppState.administradores || AppState.administradores.length === 0) {
        AppState.administradores = [
            {
                cedula: "V-11111111",
                nombre: "Administrador General BDV",
                telefono: "0416-1112233"
            }
        ];
    }
    
    if (!AppState.vendedoresAutorizados) {
        AppState.vendedoresAutorizados = ["V-12345678"]; // Vendedor demo pre-autorizado
    }
    
    if (AppState.vendedores.length === 0) {
        AppState.vendedores.push({
            cedula: "V-12345678",
            nombre: "Juan CTG Pérez",
            telefono: "0414-1234567",
            sector: "El Recreo",
            direccion: "Calle Principal #5, frente a la plaza",
            lat: 10.4806,
            lng: -66.8989,
            bdvPhone: "0414-1234567",
            bdvAcc: "01020001223344556677",
            aprobado: true // El demo empieza aprobado
        });
        
        AppState.usuariosAutorizados.push(
            { cedula: "V-87654321", sector: "El Recreo" },
            { cedula: "V-11223344", sector: "El Recreo" },
            { cedula: "V-55667788", sector: "El Recreo" }
        );
    }
    
    // Auto-aprobación retroactiva de vendedores pre-autorizados en la BD
    if (AppState.vendedores && AppState.vendedoresAutorizados) {
        AppState.vendedores.forEach(v => {
            if (AppState.vendedoresAutorizados.map(c => c.trim().toUpperCase()).includes(v.cedula.trim().toUpperCase())) {
                v.aprobado = true;
            }
        });
    }
}

function saveState() {
    const dbState = {
        administradores: AppState.administradores,
        vendedores: AppState.vendedores,
        vendedoresAutorizados: AppState.vendedoresAutorizados,
        usuariosAutorizados: AppState.usuariosAutorizados,
        usuarios: AppState.usuarios,
        compras: AppState.compras,
        simTime: AppState.simTime
    };
    localStorage.setItem('APP_GAS_STATE_V1', JSON.stringify(dbState));
    
    // Guardar sesión a sessionStorage
    if (AppState.currentUser) {
        sessionStorage.setItem('CURRENT_USER', JSON.stringify(AppState.currentUser));
    } else {
        sessionStorage.removeItem('CURRENT_USER');
    }
    
    if (AppState.currentSeller) {
        sessionStorage.setItem('CURRENT_SELLER', JSON.stringify(AppState.currentSeller));
    } else {
        sessionStorage.removeItem('CURRENT_SELLER');
    }
    
    if (AppState.currentAdmin) {
        sessionStorage.setItem('CURRENT_ADMIN', JSON.stringify(AppState.currentAdmin));
    } else {
        sessionStorage.removeItem('CURRENT_ADMIN');
    }
}

// --- UTILERÍAS DE SIMULACIÓN DE TIEMPO ---
const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

// Comprobar si se puede realizar pedidos (Jueves de 6:00 AM a 9:00 PM)
function isOrderingWindowOpen() {
    const dia = AppState.simTime.diaSemana;
    const hora = AppState.simTime.hora;
    
    if (dia !== 'Jueves') return false;
    return (hora >= 6 && hora < 21); // 6:00 AM a 8:59 PM (9:00 PM excluido/cierra a las 9pm en punto)
}

// Comprobar si el vendedor puede generar el reporte consolidado (Jueves a partir de las 10:00 PM)
function isReportWindowOpen() {
    const dia = AppState.simTime.diaSemana;
    const hora = AppState.simTime.hora;
    
    if (dia === 'Jueves') {
        return hora >= 22;
    }
    // Para facilitar pruebas, también permitimos cualquier día posterior a jueves antes del siguiente ciclo o simplemente del jueves a las 10pm en adelante.
    // Estrictamente: "Al llegar las 10 de la noche del día jueves al vendedor se le generara un pdf..."
    return (dia === 'Jueves' && hora >= 22);
}

// Comprobar si un usuario tiene un bloqueo de 72 horas activo
// En nuestra simulación, para simplificar, usaremos un timestamp simulado.
// Cada paso en días del simulador equivale a 24 horas. 
// Registraremos la fecha de compra en "horas equivalentes" de la semana simulada para calcular el bloqueo.
function getSimulatedAbsoluteHours(dia, hora) {
    const index = DIAS_SEMANA.indexOf(dia);
    return (index * 24) + hora;
}

function isUserBlocked(cedula) {
    const ultimaCompra = AppState.compras.filter(c => c.cedulaUsuario === cedula).sort((a,b) => b.horasSimuladas - a.horasSimuladas)[0];
    if (!ultimaCompra) return false;
    
    const horaActual = getSimulatedAbsoluteHours(AppState.simTime.diaSemana, AppState.simTime.hora);
    const horaCompra = ultimaCompra.horasSimuladas;
    
    // Si la hora actual es menor que la de la compra (ej. avanzamos a la siguiente semana), calculamos el ciclo semanal (7 días = 168 horas)
    let diferencia = horaActual - horaCompra;
    if (diferencia < 0) {
        diferencia += 168; // Ciclo semanal
    }
    
    return diferencia < 72; // Bloqueo de 72 horas
}

function getHoursRemainingForUnlock(cedula) {
    const ultimaCompra = AppState.compras.filter(c => c.cedulaUsuario === cedula).sort((a,b) => b.horasSimuladas - a.horasSimuladas)[0];
    if (!ultimaCompra) return 0;
    
    const horaActual = getSimulatedAbsoluteHours(AppState.simTime.diaSemana, AppState.simTime.hora);
    const horaCompra = ultimaCompra.horasSimuladas;
    
    let diferencia = horaActual - horaCompra;
    if (diferencia < 0) {
        diferencia += 168;
    }
    
    return Math.max(0, Math.ceil(72 - diferencia));
}

// --- NOTIFICACIONES / TOASTS ---
function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type} show`;
    
    let icon = 'fa-check-circle';
    if (type === 'error') icon = 'fa-times-circle';
    if (type === 'warning') icon = 'fa-exclamation-triangle';
    
    toast.innerHTML = `<i class="fas ${icon}"></i> <span>${message}</span>`;
    container.appendChild(toast);
    
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 400);
    }, 3500);
}

// --- CONFIGURACIÓN DE VISTAS (SPA) ---
function showView(viewId) {
    // Esconder todas las pantallas
    document.querySelectorAll('.view-screen').forEach(screen => {
        screen.style.display = 'none';
    });
    
    // Mostrar la pantalla seleccionada
    const target = document.getElementById(viewId);
    if (target) {
        target.style.display = 'flex';
    }
    
    // Acciones específicas de renderizado al entrar a cada vista
    if (viewId === 'view-user-dashboard') {
        loadState();
        renderUserDashboard();
    } else if (viewId === 'view-seller-dashboard') {
        loadState();
        renderSellerDashboard();
    } else if (viewId === 'view-admin-dashboard') {
        loadState();
        setupAdminAddSellerListener();
        setupAdminEditSellerListener();
        setAdminTab('pending');
    }
}

// --- FLUJO DE USUARIOS (LOGUEO / REGISTRO) ---
let tempFamilyMembers = [];

function updateFamilyUI() {
    const container = document.getElementById('family-tags-container');
    if (!container) return;
    container.innerHTML = '';
    tempFamilyMembers.forEach((member, idx) => {
        const tag = document.createElement('div');
        tag.className = 'family-tag';
        tag.innerHTML = `<span>${member.nombre} (${member.cedula})</span> <i class="fas fa-times" onclick="removeFamilyMember(${idx})"></i>`;
        container.appendChild(tag);
    });
}

window.removeFamilyMember = function(idx) {
    tempFamilyMembers.splice(idx, 1);
    updateFamilyUI();
};

// Agregar familiar temporal
document.getElementById('btn-add-family')?.addEventListener('click', () => {
    const nombreInput = document.getElementById('reg-family-nombre');
    const cedulaInput = document.getElementById('reg-family-cedula');
    
    const nombre = nombreInput.value.trim();
    const cedula = cedulaInput.value.trim();
    
    if (!nombre || !cedula) {
        showToast('Complete los datos del familiar', 'error');
        return;
    }
    
    if (tempFamilyMembers.some(m => m.cedula === cedula)) {
        showToast('Este familiar ya está agregado', 'warning');
        return;
    }
    
    tempFamilyMembers.push({ nombre, cedula });
    nombreInput.value = '';
    cedulaInput.value = '';
    updateFamilyUI();
});

// Registro de Usuario
document.getElementById('form-user-register')?.addEventListener('submit', (e) => {
    e.preventDefault();
    loadState();
    const nombre = document.getElementById('reg-user-nombre').value.trim();
    const cedula = document.getElementById('reg-user-cedula').value.trim();
    const telefono = document.getElementById('reg-user-telefono').value.trim();
    const sector = document.getElementById('reg-user-sector').value;
    const direccion = document.getElementById('reg-user-direccion').value.trim();
    
    if (!nombre || !cedula || !telefono || !sector || !direccion) {
        showToast('Complete todos los campos del registro', 'error');
        return;
    }
    
    // Regla 1: Validar si la Cédula está en el listado del vendedor
    const estaAutorizado = AppState.usuariosAutorizados.some(auth => auth.cedula === cedula && auth.sector === sector);
    if (!estaAutorizado) {
        showToast('Su cédula no se encuentra autorizada por el CTG de este sector.', 'error');
        return;
    }
    
    // Regla 2: Un solo registro de usuario por casa/cédula autorizada
    const yaRegistrado = AppState.usuarios.some(user => user.cedula === cedula);
    if (yaRegistrado) {
        showToast('Esta cédula ya posee un usuario registrado.', 'error');
        return;
    }
    
    // Guardar nuevo usuario
    const nuevoUsuario = {
        nombre,
        cedula,
        telefono,
        sector,
        direccion,
        cargaFamiliar: [...tempFamilyMembers]
    };
    
    AppState.usuarios.push(nuevoUsuario);
    saveState();
    
    showToast('Registro exitoso. Inicie sesión para continuar.', 'success');
    
    // Limpiar inputs
    e.target.reset();
    tempFamilyMembers = [];
    document.getElementById('family-tags-container').innerHTML = '';
    
    showView('view-welcome');
});

// Inicio de Sesión
document.getElementById('btn-login')?.addEventListener('click', () => {
    loadState();
    const cedulaInput = document.getElementById('login-cedula').value.trim().toUpperCase();
    if (!cedulaInput) {
        showToast('Por favor, ingrese su Cédula de Identidad.', 'warning');
        return;
    }
    
    const path = window.location.pathname.toLowerCase();
    
    // 1. Validar si es Administrador
    const admin = AppState.administradores.find(a => a.cedula.trim().toUpperCase() === cedulaInput);
    if (admin) {
        if (!path.includes('administrador.html')) {
            showToast('Acceso Denegado: Utilice el Portal de Administrador para iniciar sesión.', 'error');
            return;
        }
        AppState.currentAdmin = admin;
        AppState.currentSeller = null;
        AppState.currentUser = null;
        saveState();
        showToast(`Bienvenido Administrador: ${admin.nombre}`, 'success');
        showView('view-admin-dashboard');
        return;
    }
    
    // 2. Validar si es vendedor
    const vendedor = AppState.vendedores.find(v => v.cedula.trim().toUpperCase() === cedulaInput);
    if (vendedor) {
        if (!path.includes('vendedor.html')) {
            showToast('Acceso Denegado: Utilice el Portal de CTG para iniciar sesión.', 'error');
            return;
        }
        if (vendedor.aprobado !== true) {
            showToast('Su registro de CTG aún no ha sido aprobado por el Administrador.', 'error');
            return;
        }
        AppState.currentSeller = vendedor;
        AppState.currentUser = null;
        AppState.currentAdmin = null;
        saveState();
        showToast(`Bienvenido CTG: ${vendedor.nombre}`, 'success');
        showView('view-seller-dashboard');
        return;
    }
    
    // 3. Validar si es usuario
    const usuario = AppState.usuarios.find(u => u.cedula.trim().toUpperCase() === cedulaInput);
    if (usuario) {
        if (!path.includes('usuario.html')) {
            showToast('Acceso Denegado: Utilice el Portal de Usuario para iniciar sesión.', 'error');
            return;
        }
        AppState.currentUser = usuario;
        AppState.currentSeller = null;
        AppState.currentAdmin = null;
        saveState();
        showToast(`Bienvenido ${usuario.nombre}`, 'success');
        showView('view-user-dashboard');
        return;
    }
    
    showToast('Cédula no registrada para este portal.', 'error');
});

// Cerrar sesión
window.logout = function() {
    AppState.currentUser = null;
    AppState.currentSeller = null;
    AppState.currentAdmin = null;
    saveState();
    if (document.getElementById('login-cedula')) {
        document.getElementById('login-cedula').value = '';
    }
    showToast('Sesión cerrada correctamente', 'info');
    showView('view-welcome');
};

// --- REGISTRO DE VENDEDOR ---
// Simular GPS al cargar el sector o presionar un botón
document.getElementById('btn-get-gps')?.addEventListener('click', () => {
    // Generar coordenadas realistas de prueba de Caracas/Venezuela
    const lat = (10.4500 + Math.random() * 0.05).toFixed(6);
    const lng = (-66.9000 + Math.random() * 0.05).toFixed(6);
    
    document.getElementById('reg-seller-gps').value = `${lat}, ${lng}`;
    showToast('Coordenadas de GPS obtenidas', 'success');
});

document.getElementById('form-seller-register')?.addEventListener('submit', (e) => {
    e.preventDefault();
    loadState();
    const nombre = document.getElementById('reg-seller-nombre').value.trim();
    const cedula = document.getElementById('reg-seller-cedula').value.trim().toUpperCase();
    const telefono = document.getElementById('reg-seller-telefono').value.trim();
    const sector = document.getElementById('reg-seller-sector').value.trim();
    const direccion = document.getElementById('reg-seller-direccion').value.trim();
    const gps = document.getElementById('reg-seller-gps').value.trim();
    const bdvPhone = document.getElementById('reg-seller-bdv-phone').value.trim();
    const bdvAcc = document.getElementById('reg-seller-bdv-acc').value.trim();
    
    if (!nombre || !cedula || !telefono || !sector || !direccion || !gps || !bdvPhone || !bdvAcc) {
        showToast('Complete todos los campos', 'error');
        return;
    }
    
    // Regla 1: Validar si la Cédula del vendedor está pre-autorizada por el Administrador
    const estaAutorizado = AppState.vendedoresAutorizados && AppState.vendedoresAutorizados.map(c => c.trim().toUpperCase()).includes(cedula);
    if (!estaAutorizado) {
        showToast('Su cédula no se encuentra pre-autorizada por el Administrador.', 'error');
        return;
    }

    // Regla 2: Se puede registrar un solo vendedor por sector
    const sectorOcupado = AppState.vendedores.some(v => v.sector.toLowerCase() === sector.toLowerCase());
    if (sectorOcupado) {
        showToast('Ya existe un CTG registrado en este sector', 'error');
        return;
    }
    
    // Regla 3: Un solo registro de vendedor por cédula autorizada
    const yaRegistrado = AppState.vendedores.some(v => v.cedula.trim().toUpperCase() === cedula);
    if (yaRegistrado) {
        showToast('Esta cédula de CTG ya se encuentra registrada.', 'error');
        return;
    }
    
    const coords = gps.split(',').map(c => parseFloat(c));
    
    const nuevoVendedor = {
        nombre,
        cedula,
        telefono,
        sector,
        direccion,
        lat: coords[0] || 0,
        lng: coords[1] || 0,
        bdvPhone,
        bdvAcc,
        aprobado: true // Registrado con éxito, ya pre-aprobado por el Admin
    };
    
    AppState.vendedores.push(nuevoVendedor);
    saveState();
    
    showToast('Registro de CTG exitoso. Ya puede iniciar sesión.', 'success');
    e.target.reset();
    
    // Actualizar select de sectores en registro de usuarios
    updateSectorDropdowns();
    showView('view-welcome');
});

// Llenar dinámicamente los sectores registrados
function updateSectorDropdowns() {
    const select = document.getElementById('reg-user-sector');
    if (!select) return;
    select.innerHTML = '<option value="">Seleccione su Sector</option>';
    
    AppState.vendedores.forEach(v => {
        const option = document.createElement('option');
        option.value = v.sector;
        option.textContent = v.sector;
        select.appendChild(option);
    });
}

// --- FLUJO DE PEDIDO / COMPRA (USUARIO) ---
let orderQuantities = { '10kg': 0, '18kg': 0, '43kg': 0 };

function renderUserDashboard() {
    loadState();
    const user = AppState.currentUser;
    if (!user) return;
    
    // Mostrar detalles de bloqueo o de compra
    const openStatus = isOrderingWindowOpen();
    const blockedStatus = isUserBlocked(user.cedula);
    
    const statusDiv = document.getElementById('user-status-banner');
    const container = document.getElementById('user-order-container');
    
    // Reiniciar cantidades
    orderQuantities = { '10kg': 0, '18kg': 0, '43kg': 0 };
    
    if (blockedStatus) {
        const hoursRemaining = getHoursRemainingForUnlock(user.cedula);
        statusDiv.innerHTML = `<span class="status-badge status-badge-closed">Bloqueado por 72h</span>`;
        container.innerHTML = `
            <div class="lock-container">
                <div class="lock-icon-container">
                    <i class="fas fa-lock"></i>
                </div>
                <h2>Acceso Temporalmente Bloqueado</h2>
                <p>Has realizado un pedido recientemente. La aplicación se mantendrá bloqueada por 72 horas para garantizar el procesamiento y distribución equitativa.</p>
                <div class="card" style="width: 100%; text-align: center; background: rgba(239, 68, 68, 0.05); margin-top: 15px;">
                    <span style="font-size: 1.5rem; font-weight: bold; color: var(--danger);">${hoursRemaining} horas</span><br>
                    <span style="font-size: 0.85rem; color: var(--text-secondary);">Restantes para desbloqueo</span>
                </div>
            </div>
        `;
        return;
    }
    
    if (!openStatus) {
        statusDiv.innerHTML = `<span class="status-badge status-badge-closed">Pedidos Cerrados</span>`;
        container.innerHTML = `
            <div class="lock-container">
                <div class="lock-icon-container" style="background: rgba(245, 158, 11, 0.1); color: var(--warning);">
                    <i class="fas fa-clock"></i>
                </div>
                <h2>Pedidos no Habilitados</h2>
                <p>El único día para realizar solicitudes de gas doméstico son los <strong>jueves de 6:00 AM a 9:00 PM</strong>.</p>
                <p style="font-size: 0.85rem; margin-top: 10px;">Usa el Panel de Simulación para cambiar el día de la semana y probar el flujo de compra.</p>
            </div>
        `;
        return;
    }
    
    // Mostrar interfaz de selección de cilindros normal
    statusDiv.innerHTML = `<span class="status-badge status-badge-open">Pedidos Habilitados</span>`;
    container.innerHTML = `
        <div style="margin-bottom: 15px;">
            <p style="font-size: 0.9rem; color: var(--text-secondary);">Selecciona la cantidad de cilindros que deseas solicitar:</p>
        </div>
        <div style="display: flex; flex-direction: column; gap: 12px;">
            <!-- Cilindro 10kg -->
            <div class="cylinder-card" id="card-10kg">
                <div class="cylinder-info">
                    <div class="cylinder-icon-container"><i class="fas fa-fire-alt"></i></div>
                    <div>
                        <h4 style="margin:0;">Bombona 10 Kg</h4>
                        <span style="color: var(--accent); font-weight: 700;">Bs. ${PRECIOS['10kg'].toFixed(2)}</span>
                    </div>
                </div>
                <div class="cylinder-qty-selector">
                    <button class="qty-btn" onclick="adjustQty('10kg', -1)">-</button>
                    <span class="qty-value" id="qty-10kg">0</span>
                    <button class="qty-btn" onclick="adjustQty('10kg', 1)">+</button>
                </div>
            </div>
            
            <!-- Cilindro 18kg -->
            <div class="cylinder-card" id="card-18kg">
                <div class="cylinder-info">
                    <div class="cylinder-icon-container"><i class="fas fa-fire-alt"></i></div>
                    <div>
                        <h4 style="margin:0;">Bombona 18 Kg</h4>
                        <span style="color: var(--accent); font-weight: 700;">Bs. ${PRECIOS['18kg'].toFixed(2)}</span>
                    </div>
                </div>
                <div class="cylinder-qty-selector">
                    <button class="qty-btn" onclick="adjustQty('18kg', -1)">-</button>
                    <span class="qty-value" id="qty-18kg">0</span>
                    <button class="qty-btn" onclick="adjustQty('18kg', 1)">+</button>
                </div>
            </div>
            
            <!-- Cilindro 43kg -->
            <div class="cylinder-card" id="card-43kg">
                <div class="cylinder-info">
                    <div class="cylinder-icon-container"><i class="fas fa-fire-alt"></i></div>
                    <div>
                        <h4 style="margin:0;">Bombona 43 Kg</h4>
                        <span style="color: var(--accent); font-weight: 700;">Bs. ${PRECIOS['43kg'].toFixed(2)}</span>
                    </div>
                </div>
                <div class="cylinder-qty-selector">
                    <button class="qty-btn" onclick="adjustQty('43kg', -1)">-</button>
                    <span class="qty-value" id="qty-43kg">0</span>
                    <button class="qty-btn" onclick="adjustQty('43kg', 1)">+</button>
                </div>
            </div>
        </div>
        
        <div class="card" style="margin-top: 15px; background: rgba(255,255,255,0.02);">
            <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
                <span>Total Solicitado:</span>
                <span id="label-total-qty" style="font-weight:bold;">0 bombonas</span>
            </div>
            <div style="display:flex; justify-content:space-between;">
                <span>Monto Total a Pagar:</span>
                <span id="label-total-price" style="font-weight:bold; color: var(--accent); font-size:1.2rem;">Bs. 0.00</span>
            </div>
        </div>
        
        <button class="btn btn-primary" id="btn-review-order" onclick="openReviewOrder()" style="margin-top: 10px;" disabled>
            <i class="fas fa-shopping-cart"></i> Verificar Pedido y Pagar
        </button>
    `;
}

window.adjustQty = function(type, delta) {
    const current = orderQuantities[type] || 0;
    const newVal = Math.max(0, current + delta);
    orderQuantities[type] = newVal;
    
    // Actualizar UI
    document.getElementById(`qty-${type}`).textContent = newVal;
    
    const card = document.getElementById(`card-${type}`);
    if (newVal > 0) {
        card.classList.add('selected');
    } else {
        card.classList.remove('selected');
    }
    
    const totalQty = orderQuantities['10kg'] + orderQuantities['18kg'] + orderQuantities['43kg'];
    const totalCost = (orderQuantities['10kg'] * PRECIOS['10kg']) + 
                      (orderQuantities['18kg'] * PRECIOS['18kg']) + 
                      (orderQuantities['43kg'] * PRECIOS['43kg']);
                      
    document.getElementById('label-total-qty').textContent = `${totalQty} bombona${totalQty !== 1 ? 's' : ''}`;
    document.getElementById('label-total-price').textContent = `Bs. ${totalCost.toFixed(2)}`;
    
    document.getElementById('btn-review-order').disabled = (totalQty === 0);
};

// Confirmación y Pago
window.openReviewOrder = function() {
    showView('view-checkout');
    
    const user = AppState.currentUser;
    document.getElementById('chk-user-name').textContent = user.nombre;
    document.getElementById('chk-user-cedula').textContent = user.cedula;
    document.getElementById('chk-user-phone').textContent = user.telefono;
    document.getElementById('chk-user-address').textContent = `${user.sector}, ${user.direccion}`;
    
    const detailContainer = document.getElementById('checkout-items-detail');
    detailContainer.innerHTML = '';
    
    let total = 0;
    Object.keys(orderQuantities).forEach(key => {
        const qty = orderQuantities[key];
        if (qty > 0) {
            const cost = qty * PRECIOS[key];
            total += cost;
            detailContainer.innerHTML += `
                <div class="order-detail-row">
                    <span>Cilindro ${key} (x${qty})</span>
                    <span>Bs. ${cost.toFixed(2)}</span>
                </div>
            `;
        }
    });
    
    detailContainer.innerHTML += `
        <div class="order-detail-row">
            <span>Monto Total:</span>
            <span>Bs. ${total.toFixed(2)}</span>
        </div>
    `;
    
    document.getElementById('checkout-amount-label').textContent = `Bs. ${total.toFixed(2)}`;
};

document.getElementById('form-checkout-payment')?.addEventListener('submit', (e) => {
    e.preventDefault();
    loadState();
    const payMethod = document.getElementById('chk-pay-method').value;
    const refNum = document.getElementById('chk-ref-num').value.trim();
    
    if (!payMethod || !refNum) {
        showToast('Por favor ingrese los datos de pago y número de referencia', 'error');
        return;
    }
    
    const totalCost = (orderQuantities['10kg'] * PRECIOS['10kg']) + 
                      (orderQuantities['18kg'] * PRECIOS['18kg']) + 
                      (orderQuantities['43kg'] * PRECIOS['43kg']);
                      
    const user = AppState.currentUser;
    const absHours = getSimulatedAbsoluteHours(AppState.simTime.diaSemana, AppState.simTime.hora);
    
    const nuevaCompra = {
        id: "GAS-" + Math.floor(Math.random()*900000 + 100000),
        cedulaUsuario: user.cedula,
        nombreUsuario: user.nombre,
        telefonoUsuario: user.telefono,
        sector: user.sector,
        detalle: { ...orderQuantities },
        montoTotal: totalCost,
        metodoPago: payMethod,
        referencia: refNum,
        fechaSimulada: `${AppState.simTime.diaSemana} ${AppState.simTime.hora.toString().padStart(2,'0')}:${AppState.simTime.minutos.toString().padStart(2,'0')}`,
        horasSimuladas: absHours
    };
    
    AppState.compras.push(nuevaCompra);
    saveState();
    
    showToast('Pedido realizado y pagado con éxito', 'success');
    
    // Generar PDF para el usuario
    generateReceiptPDF(nuevaCompra, user);
    
    // Limpiar variables de pedido
    orderQuantities = { '10kg': 0, '18kg': 0, '43kg': 0 };
    e.target.reset();
    
    // Redirigir y forzar render de dashboard (que ahora se mostrará bloqueado)
    showView('view-user-dashboard');
});

// --- GENERACIÓN DE PDF RECIBO (JSPDF) ---
function generateReceiptPDF(compra, usuario) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({
        unit: 'mm',
        format: [80, 150] // Formato ticket de recibo móvil
    });
    
    // Encabezado
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(37, 99, 235); // Blue
    doc.text("PDVSA GAS COMUNAL - EL VALLE", 40, 12, { align: "center" });
    
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 100);
    doc.setFont("helvetica", "normal");
    doc.text("RECIBO DE SOLICITUD Y PAGO", 40, 17, { align: "center" });
    doc.text("----------------------------------------------------------------", 40, 21, { align: "center" });
    
    // Información de Pedido
    doc.setFont("helvetica", "bold");
    doc.setTextColor(0, 0, 0);
    doc.text(`ID Compra: ${compra.id}`, 8, 26);
    doc.setFont("helvetica", "normal");
    doc.text(`Fecha: ${compra.fechaSimulada} (Simulada)`, 8, 31);
    
    // Información del Cliente
    doc.text(`Cliente: ${usuario.nombre}`, 8, 38);
    doc.text(`Cédula: ${usuario.cedula}`, 8, 43);
    doc.text(`Teléfono: ${usuario.telefono}`, 8, 48);
    doc.text(`Sector: ${usuario.sector}`, 8, 53);
    doc.text(`Dir: ${usuario.direccion.substring(0, 35)}`, 8, 58);
    
    doc.text("----------------------------------------------------------------", 40, 63, { align: "center" });
    
    // Detalles
    doc.setFont("helvetica", "bold");
    doc.text("CILINDROS SOLICITADOS", 8, 68);
    
    doc.setFont("helvetica", "normal");
    let y = 74;
    Object.keys(compra.detalle).forEach(size => {
        const qty = compra.detalle[size];
        if (qty > 0) {
            const sizeCost = qty * PRECIOS[size];
            doc.text(`Cilindro GLP ${size} (x${qty})`, 8, y);
            doc.text(`Bs. ${sizeCost.toFixed(2)}`, 72, y, { align: "right" });
            y += 6;
        }
    });
    
    doc.text("----------------------------------------------------------------", 40, y, { align: "center" });
    y += 5;
    
    // Pago
    doc.setFont("helvetica", "bold");
    doc.text("TOTAL PAGADO:", 8, y);
    doc.text(`Bs. ${compra.montoTotal.toFixed(2)}`, 72, y, { align: "right" });
    
    y += 6;
    doc.setFont("helvetica", "normal");
    doc.text(`Método: ${compra.metodoPago.toUpperCase()}`, 8, y);
    y += 5;
    doc.text(`Referencia: ${compra.referencia}`, 8, y);
    
    y += 10;
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7);
    doc.text("Gracias por su compra. Su cilindro será entregado", 40, y, { align: "center" });
    doc.text("en el transcurso de los próximos días.", 40, y + 4, { align: "center" });
    
    doc.save(`Recibo_Gas_${compra.id}.pdf`);
    showToast('Recibo PDF descargado con éxito', 'success');
}

// --- VENDEDOR DASHBOARD ---
let selectedAuthSector = "";

function renderSellerDashboard() {
    loadState();
    const seller = AppState.currentSeller;
    if (!seller) return;
    
    document.getElementById('seller-profile-name').textContent = seller.nombre;
    document.getElementById('seller-profile-sector').textContent = seller.sector;
    document.getElementById('seller-profile-address').textContent = seller.direccion;
    document.getElementById('seller-profile-gps').textContent = `${seller.lat}, ${seller.lng}`;
    document.getElementById('seller-profile-bdv-phone').textContent = seller.bdvPhone || '-';
    document.getElementById('seller-profile-bdv-acc').textContent = seller.bdvAcc || '-';
    
    // Renderizado de lista de compras en tiempo real de su sector
    const purchasesList = document.getElementById('seller-purchases-list');
    const myPurchases = AppState.compras.filter(c => c.sector === seller.sector);
    
    purchasesList.innerHTML = '';
    if (myPurchases.length === 0) {
        purchasesList.innerHTML = '<p style="color:var(--text-muted); font-style:italic; text-align:center; padding: 10px 0;">No se registran compras en este sector hoy.</p>';
    } else {
        myPurchases.forEach(compra => {
            const summaryDetail = Object.entries(compra.detalle)
                .filter(([_, q]) => q > 0)
                .map(([size, q]) => `${q}x (${size})`)
                .join(', ');
                
            purchasesList.innerHTML += `
                <div class="auth-item" style="flex-direction:column; align-items:flex-start; gap:4px;">
                    <div style="display:flex; justify-content:space-between; width:100%; font-weight:bold;">
                        <span>${compra.nombreUsuario} (${compra.cedulaUsuario})</span>
                        <span style="color:var(--accent);">Bs. ${compra.montoTotal.toFixed(2)}</span>
                    </div>
                    <div style="font-size:0.8rem; color:var(--text-secondary);">
                        <i class="fas fa-shopping-basket"></i> ${summaryDetail} <br>
                        <i class="fas fa-receipt"></i> Ref: ${compra.referencia} (${compra.metodoPago})
                    </div>
                </div>
            `;
        });
    }
    
    // Renderizado de lista de cédulas autorizadas por el vendedor en este sector
    const authListContainer = document.getElementById('seller-auth-list');
    const myAuths = AppState.usuariosAutorizados.filter(auth => auth.sector === seller.sector);
    
    authListContainer.innerHTML = '';
    if (myAuths.length === 0) {
        authListContainer.innerHTML = '<p style="color:var(--text-muted); font-style:italic; text-align:center;">No hay cédulas autorizadas registradas.</p>';
    } else {
        myAuths.forEach((auth, idx) => {
            // Conseguir el índice real en la base de datos
            const realIdx = AppState.usuariosAutorizados.findIndex(a => a.cedula === auth.cedula && a.sector === auth.sector);
            authListContainer.innerHTML += `
                <div class="auth-item">
                    <span><i class="fas fa-home"></i> Cédula: <strong>${auth.cedula}</strong></span>
                    <button class="qty-btn" onclick="removeAuthorizedUser(${realIdx})" style="background:rgba(239,68,68,0.2); color:var(--danger);"><i class="fas fa-trash"></i></button>
                </div>
            `;
        });
    }
    
    // Estado del PDF consolidado
    const isReadyForPdf = isReportWindowOpen();
    const pdfBtn = document.getElementById('btn-seller-consolidated-pdf');
    const pdfWarning = document.getElementById('seller-pdf-time-warning');
    
    if (isReadyForPdf) {
        pdfBtn.disabled = false;
        pdfWarning.style.color = 'var(--success)';
        pdfWarning.innerHTML = '<i class="fas fa-check-circle"></i> ¡Reporte consolidado listo para descargar!';
    } else {
        pdfBtn.disabled = true;
        pdfWarning.style.color = 'var(--warning)';
        pdfWarning.innerHTML = '<i class="fas fa-info-circle"></i> El PDF se habilitará automáticamente los jueves a las 10:00 PM.';
    }
}

// Agregar autorización de Cédula (Vendedor)
document.getElementById('form-add-authorized')?.addEventListener('submit', (e) => {
    e.preventDefault();
    loadState();
    const seller = AppState.currentSeller;
    if (!seller) return;
    
    const cedula = document.getElementById('auth-new-cedula').value.trim();
    if (!cedula) {
        showToast('Ingrese la cédula a autorizar', 'warning');
        return;
    }
    
    // Evitar duplicados en el sector
    const existe = AppState.usuariosAutorizados.some(auth => auth.cedula === cedula && auth.sector === seller.sector);
    if (existe) {
        showToast('Esta cédula ya se encuentra autorizada en su sector', 'warning');
        return;
    }
    
    AppState.usuariosAutorizados.push({
        cedula,
        sector: seller.sector
    });
    saveState();
    
    showToast('Cédula autorizada con éxito', 'success');
    document.getElementById('auth-new-cedula').value = '';
    renderSellerDashboard();
});

window.removeAuthorizedUser = function(idx) {
    if (confirm('¿Está seguro de remover esta cédula autorizada?')) {
        AppState.usuariosAutorizados.splice(idx, 1);
        saveState();
        showToast('Autorización removida', 'info');
        renderSellerDashboard();
    }
};

// --- PDF CONSOLIDADO DE VENDEDOR (JUEVES 10 PM) ---
document.getElementById('btn-seller-consolidated-pdf')?.addEventListener('click', () => {
    generateSellerConsolidatedPDF();
});

function generateSellerConsolidatedPDF() {
    const seller = AppState.currentSeller;
    if (!seller) return;
    
    const myPurchases = AppState.compras.filter(c => c.sector === seller.sector);
    
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    // Cabecera del PDF
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.setTextColor(37, 99, 235);
    doc.text("REPORTE CONSOLIDADO DE VENTAS GLP", 14, 20);
    
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.setFont("helvetica", "normal");
    doc.text(`Sector: ${seller.sector} | CTG: ${seller.nombre}`, 14, 26);
    doc.text(`Dirección: ${seller.direccion} | GPS: ${seller.lat}, ${seller.lng}`, 14, 31);
    doc.text(`Fecha del Reporte: Jueves 10:00 PM (Simulada)`, 14, 36);
    
    doc.line(14, 40, 196, 40);
    
    // Encabezado de la tabla
    let y = 48;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(0, 0, 0);
    doc.text("Cliente / Cédula / Telf", 14, y);
    doc.text("10kg", 85, y);
    doc.text("18kg", 97, y);
    doc.text("43kg", 109, y);
    doc.text("Pago (Bs.)", 123, y);
    doc.text("Referencia", 145, y);
    
    doc.line(14, y + 2, 196, y + 2);
    y += 8;
    
    let total10 = 0;
    let total18 = 0;
    let total43 = 0;
    let totalMonto = 0;
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    
    if (myPurchases.length === 0) {
        doc.setFont("helvetica", "italic");
        doc.text("No se registraron ventas en esta jornada de jueves.", 14, y);
        y += 10;
    } else {
        myPurchases.forEach(compra => {
            const line1 = `${compra.nombreUsuario}`;
            const line2 = `CI: ${compra.cedulaUsuario} | Telf: ${compra.telefonoUsuario}`;
            
            doc.setFont("helvetica", "bold");
            doc.text(line1, 14, y);
            doc.setFont("helvetica", "normal");
            doc.text(line2, 14, y + 4);
            
            // Cantidades
            const q10 = compra.detalle['10kg'] || 0;
            const q18 = compra.detalle['18kg'] || 0;
            const q43 = compra.detalle['43kg'] || 0;
            
            doc.text(q10.toString(), 87, y + 2);
            doc.text(q18.toString(), 99, y + 2);
            doc.text(q43.toString(), 111, y + 2);
            
            // Pago e Info
            doc.text(`Bs. ${compra.montoTotal.toFixed(2)}`, 123, y + 2);
            doc.text(`${compra.referencia} (${compra.metodoPago.toUpperCase()})`, 145, y + 2);
            
            total10 += q10;
            total18 += q18;
            total43 += q43;
            totalMonto += compra.montoTotal;
            
            doc.line(14, y + 6, 196, y + 6, "FD");
            y += 11;
        });
    }
    
    // Fila de Totales
    y += 4;
    doc.line(14, y, 196, y);
    y += 6;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("TOTALES GENERALES DEL SECTOR", 14, y);
    
    y += 8;
    doc.setFontSize(9);
    doc.text(`Total Cilindros 10 Kg: ${total10}`, 14, y);
    doc.text(`Total Cilindros 18 Kg: ${total18}`, 80, y);
    doc.text(`Total Cilindros 43 Kg: ${total43}`, 146, y);
    
    y += 8;
    doc.setFontSize(11);
    doc.setTextColor(37, 99, 235);
    doc.text(`RECAUDACIÓN TOTAL EN EL SECTOR: Bs. ${totalMonto.toFixed(2)}`, 14, y);
    
    doc.save(`Reporte_Consolidado_Gas_${seller.sector.replace(/\s+/g, '_')}.pdf`);
    showToast('Reporte consolidado PDF descargado con éxito', 'success');
}

// --- MANIPULACIÓN DEL PANEL DE SIMULACIÓN (DÍA/HORA) ---
function initSimulator() {
    const diaSelect = document.getElementById('sim-day-select');
    const horaSelect = document.getElementById('sim-hour-select');
    const minSelect = document.getElementById('sim-minute-select');
    
    if (!diaSelect || !horaSelect) return;
    
    // Cargar select de días
    diaSelect.innerHTML = '';
    DIAS_SEMANA.forEach(d => {
        const opt = document.createElement('option');
        opt.value = d;
        opt.textContent = d;
        diaSelect.appendChild(opt);
    });
    
    // Cargar select de horas (0-23)
    horaSelect.innerHTML = '';
    for(let h=0; h<24; h++) {
        const opt = document.createElement('option');
        opt.value = h;
        opt.textContent = `${h.toString().padStart(2,'0')}:00`;
        horaSelect.appendChild(opt);
    }
    
    // Cargar valores actuales en la interfaz
    diaSelect.value = AppState.simTime.diaSemana;
    horaSelect.value = AppState.simTime.hora;
    
    // Escuchar cambios
    diaSelect.addEventListener('change', (e) => {
        AppState.simTime.diaSemana = e.target.value;
        updateSimulatedTimeDisplay();
        saveState();
        refreshActiveDashboard();
    });
    
    horaSelect.addEventListener('change', (e) => {
        AppState.simTime.hora = parseInt(e.target.value);
        updateSimulatedTimeDisplay();
        saveState();
        refreshActiveDashboard();
    });
    
    updateSimulatedTimeDisplay();
}

function updateSimulatedTimeDisplay() {
    const timeStr = `${AppState.simTime.diaSemana} a las ${AppState.simTime.hora.toString().padStart(2,'0')}:00`;
    
    // Actualizar visualizaciones del simulador
    document.querySelectorAll('.simulated-time-lbl').forEach(el => {
        el.textContent = timeStr;
    });
    
    // Actualizar badges de estado en el header
    const windowOpen = isOrderingWindowOpen();
    document.querySelectorAll('.simulated-time-badge').forEach(el => {
        if (windowOpen) {
            el.className = 'status-badge status-badge-open simulated-time-badge';
            el.textContent = 'Pedidos Abiertos';
        } else {
            el.className = 'status-badge status-badge-closed simulated-time-badge';
            el.textContent = 'Pedidos Cerrados';
        }
    });
}

function refreshActiveDashboard() {
    if (AppState.currentUser) {
        renderUserDashboard();
    } else if (AppState.currentSeller) {
        renderSellerDashboard();
    }
}

// Botones rápidos del simulador
window.setSimTimeQuick = function(dia, hora) {
    document.getElementById('sim-day-select').value = dia;
    document.getElementById('sim-hour-select').value = hora;
    
    AppState.simTime.diaSemana = dia;
    AppState.simTime.hora = parseInt(hora);
    
    updateSimulatedTimeDisplay();
    saveState();
    refreshActiveDashboard();
    showToast(`Tiempo cambiado a: ${dia} - ${hora}:00`, 'info');
};

// --- SIMULADOR DE PAGO BANCO DE VENEZUELA ---
window.openBdvSimulation = function() {
    const user = AppState.currentUser;
    if (!user) return;
    
    // Buscar el vendedor de este sector
    const sectorVendedor = AppState.vendedores.find(v => v.sector === user.sector) || {
        nombre: "Representante CTG",
        cedula: "V-12345678",
        telefono: "0414-1234567",
        bdvPhone: "0414-1234567",
        bdvAcc: "01020001223344556677"
    };
    
    const totalCost = (orderQuantities['10kg'] * PRECIOS['10kg']) + 
                      (orderQuantities['18kg'] * PRECIOS['18kg']) + 
                      (orderQuantities['43kg'] * PRECIOS['43kg']);
                      
    document.getElementById('bdv-dest-phone').textContent = sectorVendedor.bdvPhone || sectorVendedor.telefono;
    document.getElementById('bdv-dest-id').textContent = sectorVendedor.cedula;
    document.getElementById('bdv-dest-acc').textContent = sectorVendedor.bdvAcc || '-';
    document.getElementById('bdv-dest-amount').textContent = `Bs. ${totalCost.toFixed(2)}`;
    document.getElementById('bdv-user-phone').value = user.telefono;
    document.getElementById('bdv-user-pin').value = "";
    
    showView('view-bdv-payment');
};

window.executeBdvMockTransfer = function() {
    const pin = document.getElementById('bdv-user-pin').value.trim();
    if (!pin) {
        showToast("Debe ingresar su clave SMS de confirmación", "error");
        return;
    }
    
    showToast("Conectando con BDVNet...", "info");
    
    setTimeout(() => {
        // Generar número de referencia BDV realístico de 6 dígitos
        const refNum = Math.floor(100000 + Math.random() * 900000).toString();
        
        // Auto-llenar la referencia en el formulario de la app de gas
        document.getElementById('chk-ref-num').value = refNum;
        
        showToast("Pago BDV Aprobado Exitosamente", "success");
        showView('view-checkout');
    }, 1200);
};

// --- REGISTRO DE ADMINISTRADOR ---
document.getElementById('form-admin-register')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const nombre = document.getElementById('reg-admin-nombre').value.trim();
    const cedula = document.getElementById('reg-admin-cedula').value.trim();
    const telefono = document.getElementById('reg-admin-telefono').value.trim();
    const code = document.getElementById('reg-admin-code').value.trim();
    
    if (!nombre || !cedula || !telefono || !code) {
        showToast('Complete todos los campos', 'error');
        return;
    }
    
    // Código de permisología requerido para administradores
    if (code.toUpperCase() !== "VALLE2026") {
        showToast('Código de permisología inválido', 'error');
        return;
    }
    
    // Regla: Máximo 3 administradores
    if (AppState.administradores.length >= 3) {
        showToast('Límite alcanzado: Ya se encuentran registrados 3 administradores.', 'error');
        return;
    }
    
    // Evitar duplicados
    if (AppState.administradores.some(a => a.cedula === cedula)) {
        showToast('Esta cédula ya se encuentra registrada como Administrador.', 'error');
        return;
    }
    
    const nuevoAdmin = { nombre, cedula, telefono };
    AppState.administradores.push(nuevoAdmin);
    saveState();
    
    showToast('Administrador registrado con éxito', 'success');
    e.target.reset();
    showView('view-welcome');
});

// --- LÓGICA DE CONTROL DEL ADMINISTRADOR ---
let activeAdminTab = "pending";

window.setAdminTab = function(tab) {
    activeAdminTab = tab;
    
    const secPending = document.getElementById('admin-section-pending');
    const secAllData = document.getElementById('admin-section-alldata');
    const btnPending = document.getElementById('tab-admin-pending');
    const btnAllData = document.getElementById('tab-admin-alldata');
    
    if (tab === 'pending') {
        secPending.style.display = 'flex';
        secAllData.style.display = 'none';
        btnPending.className = 'btn btn-primary';
        btnAllData.className = 'btn btn-secondary';
    } else {
        secPending.style.display = 'none';
        secAllData.style.display = 'flex';
        btnPending.className = 'btn btn-secondary';
        btnAllData.className = 'btn btn-primary';
    }
    renderAdminDashboard();
};

window.renderAdminDashboard = function() {
    loadState();
    const admin = AppState.currentAdmin;
    if (!admin) return;
    
    document.getElementById('admin-profile-name').textContent = admin.nombre;
    document.getElementById('admin-profile-cedula').textContent = `CI: ${admin.cedula}`;
    
    // Renderizado de Vendedores Autorizados
    const authList = document.getElementById('admin-authorized-sellers-list');
    if (authList) {
        authList.innerHTML = '';
        if (!AppState.vendedoresAutorizados || AppState.vendedoresAutorizados.length === 0) {
            authList.innerHTML = '<p style="color:var(--text-muted); font-style:italic; text-align:center; padding:10px 0; font-size:0.85rem;">No hay personal CTG autorizado registrado.</p>';
        } else {
            AppState.vendedoresAutorizados.forEach((cedula, idx) => {
                const item = document.createElement('div');
                item.className = 'auth-item';
                item.style.cssText = 'display:flex; justify-content:space-between; align-items:center; padding:10px 14px; background: rgba(255,255,255,0.02); border-radius:10px; border: 1px solid var(--bg-card-border);';
                
                // Verificar si ya se registró
                const regist = AppState.vendedores.find(v => v.cedula === cedula);
                const infoText = regist ? `<span style="color: var(--success); font-size:0.75rem; font-weight:600;">Registrado (${regist.nombre})</span>` : '<span style="color: var(--text-muted); font-size:0.75rem;">Pendiente de Registro</span>';
                
                const editBtnHtml = regist ? `
                    <button class="qty-btn btn-edit-auth" style="background:rgba(37,99,235,0.2); color:var(--primary); border:none; width:30px; height:30px; border-radius:8px; display:flex; align-items:center; justify-content:center; cursor:pointer;" title="Editar Datos de CTG"><i class="fas fa-edit"></i></button>
                ` : '';
                
                item.innerHTML = `
                    <div style="display:flex; flex-direction:column; gap:2px;">
                        <span style="font-weight:600;"><i class="fas fa-id-card" style="color: var(--accent); margin-right:6px;"></i> ${cedula}</span>
                        ${infoText}
                    </div>
                    <div style="display:flex; gap:6px;">
                        ${editBtnHtml}
                        <button class="qty-btn btn-remove-auth" style="background:rgba(239,68,68,0.2); color:var(--danger); border:none; width:30px; height:30px; border-radius:8px; display:flex; align-items:center; justify-content:center; cursor:pointer;" title="Remover Autorización"><i class="fas fa-trash"></i></button>
                    </div>
                `;
                
                if (regist) {
                    item.querySelector('.btn-edit-auth').addEventListener('click', () => {
                        openAdminEditModal(cedula);
                    });
                }
                
                item.querySelector('.btn-remove-auth').addEventListener('click', () => {
                    removeAuthorizedSeller(idx);
                });
                
                authList.appendChild(item);
            });
        }
    }
    
    // Renders de la pestaña "Ver Datos"
    if (activeAdminTab === 'all-data') {
        // Usuarios
        const usersContainer = document.getElementById('admin-users-list');
        usersContainer.innerHTML = '';
        if (AppState.usuarios.length === 0) {
            usersContainer.innerHTML = '<p style="color:var(--text-muted); font-size:0.8rem;">Ningún usuario registrado.</p>';
        } else {
            AppState.usuarios.forEach(u => {
                usersContainer.innerHTML += `
                    <div class="auth-item">
                        <span>${u.nombre} (CI: ${u.cedula})</span>
                        <span style="font-size:0.75rem; color:var(--text-muted);">${u.sector}</span>
                    </div>
                `;
            });
        }
        
        // Vendedores Aprobados
        const sellersContainer = document.getElementById('admin-sellers-list');
        sellersContainer.innerHTML = '';
        const approvedSellers = AppState.vendedores.filter(v => v.aprobado === true);
        if (approvedSellers.length === 0) {
            sellersContainer.innerHTML = '<p style="color:var(--text-muted); font-size:0.8rem;">Ningún CTG aprobado.</p>';
        } else {
            approvedSellers.forEach(v => {
                sellersContainer.innerHTML += `
                    <div class="auth-item">
                        <span>${v.nombre} (CI: ${v.cedula})</span>
                        <span style="font-size:0.75rem; color:var(--success);">${v.sector}</span>
                    </div>
                `;
            });
        }
        
        // Historial Global de Compras
        const purchasesContainer = document.getElementById('admin-purchases-list');
        purchasesContainer.innerHTML = '';
        if (AppState.compras.length === 0) {
            purchasesContainer.innerHTML = '<p style="color:var(--text-muted); font-size:0.8rem;">No hay historial de compras.</p>';
        } else {
            AppState.compras.forEach(c => {
                purchasesContainer.innerHTML += `
                    <div class="auth-item" style="flex-direction:column; align-items:flex-start; gap:2px;">
                        <div style="display:flex; justify-content:space-between; width:100%; font-weight:bold; font-size:0.8rem;">
                            <span>${c.nombreUsuario} (CI: ${c.cedulaUsuario})</span>
                            <span style="color:var(--accent);">Bs. ${c.montoTotal.toFixed(2)}</span>
                        </div>
                        <div style="font-size:0.75rem; color:var(--text-muted);">
                            Sector: ${c.sector} | Ref: ${c.referencia}
                        </div>
                    </div>
                `;
            });
        }
    }
};

window.removeAuthorizedSeller = function(idx) {
    if (confirm('¿Está seguro de remover la autorización para esta cédula?')) {
        AppState.vendedoresAutorizados.splice(idx, 1);
        saveState();
        showToast('Autorización de CTG removida', 'info');
        renderAdminDashboard();
    }
};

function setupAdminAddSellerListener() {
    const form = document.getElementById('form-admin-add-authorized-seller');
    if (!form) return;
    
    if (form.dataset.listenerAttached) return;
    form.dataset.listenerAttached = "true";
    
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById('auth-seller-new-cedula');
        const cedula = input.value.trim().toUpperCase();
        if (!cedula) return;
        
        if (!AppState.vendedoresAutorizados) {
            AppState.vendedoresAutorizados = [];
        }
        
        if (AppState.vendedoresAutorizados.map(c => c.trim().toUpperCase()).includes(cedula)) {
            showToast('Esta cédula ya está autorizada.', 'warning');
            return;
        }
        
        AppState.vendedoresAutorizados.push(cedula);
        saveState();
        showToast('Cédula de CTG autorizada con éxito.', 'success');
        input.value = '';
        renderAdminDashboard();
    });
}

window.openAdminEditModal = function(cedula) {
    loadState();
    const seller = AppState.vendedores.find(v => v.cedula === cedula);
    if (!seller) {
        showToast('Error: No se encontró el CTG.', 'error');
        return;
    }
    
    document.getElementById('edit-seller-original-cedula').value = seller.cedula;
    document.getElementById('edit-seller-nombre').value = seller.nombre;
    document.getElementById('edit-seller-cedula').value = seller.cedula;
    document.getElementById('edit-seller-telefono').value = seller.telefono;
    document.getElementById('edit-seller-sector').value = seller.sector;
    document.getElementById('edit-seller-direccion').value = seller.direccion;
    document.getElementById('edit-seller-bdv-phone').value = seller.bdvPhone || '';
    document.getElementById('edit-seller-bdv-acc').value = seller.bdvAcc || '';
    document.getElementById('edit-seller-gps').value = `${seller.lat}, ${seller.lng}`;
    
    document.getElementById('admin-edit-seller-modal').style.display = 'flex';
};

window.closeAdminEditModal = function() {
    document.getElementById('admin-edit-seller-modal').style.display = 'none';
};

function setupAdminEditSellerListener() {
    const form = document.getElementById('form-admin-edit-seller');
    if (!form) return;
    
    if (form.dataset.listenerAttached) return;
    form.dataset.listenerAttached = "true";
    
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        loadState();
        
        const originalCedula = document.getElementById('edit-seller-original-cedula').value;
        const newCedula = document.getElementById('edit-seller-cedula').value.trim().toUpperCase();
        const nombre = document.getElementById('edit-seller-nombre').value.trim();
        const telefono = document.getElementById('edit-seller-telefono').value.trim();
        const sector = document.getElementById('edit-seller-sector').value.trim();
        const direccion = document.getElementById('edit-seller-direccion').value.trim();
        const gps = document.getElementById('edit-seller-gps').value.trim();
        const bdvPhone = document.getElementById('edit-seller-bdv-phone').value.trim();
        const bdvAcc = document.getElementById('edit-seller-bdv-acc').value.trim();
        
        if (!nombre || !newCedula || !telefono || !sector || !direccion || !gps || !bdvPhone || !bdvAcc) {
            showToast('Complete todos los campos', 'error');
            return;
        }
        
        if (newCedula !== originalCedula) {
            const yaRegistrado = AppState.vendedores.some(v => v.cedula === newCedula);
            if (yaRegistrado) {
                showToast('Esta nueva cédula ya se encuentra registrada por otro CTG.', 'error');
                return;
            }
            
            // Reemplazar la cédula autorizada antigua por la nueva
            const authIdx = AppState.vendedoresAutorizados.indexOf(originalCedula);
            if (authIdx !== -1) {
                AppState.vendedoresAutorizados[authIdx] = newCedula;
            } else {
                AppState.vendedoresAutorizados.push(newCedula);
            }
        }
        
        const idx = AppState.vendedores.findIndex(v => v.cedula === originalCedula);
        if (idx === -1) {
            showToast('Error al buscar el CTG a modificar.', 'error');
            return;
        }
        
        const coords = gps.split(',').map(c => parseFloat(c));
        
        AppState.vendedores[idx].cedula = newCedula;
        AppState.vendedores[idx].nombre = nombre;
        AppState.vendedores[idx].telefono = telefono;
        AppState.vendedores[idx].sector = sector;
        AppState.vendedores[idx].direccion = direccion;
        AppState.vendedores[idx].lat = coords[0] || 0;
        AppState.vendedores[idx].lng = coords[1] || 0;
        AppState.vendedores[idx].bdvPhone = bdvPhone;
        AppState.vendedores[idx].bdvAcc = bdvAcc;
        
        saveState();
        showToast('Datos de CTG modificados con éxito.', 'success');
        closeAdminEditModal();
        renderAdminDashboard();
    });
}

// Permitir al Admin simular y saltar a los otros perfiles (Switch profile)
window.adminQuickSwitch = function(role) {
    if (role === 'vendedor') {
        // Encontrar primer vendedor aprobado
        const seller = AppState.vendedores.find(v => v.aprobado === true);
        if (seller) {
            AppState.currentSeller = seller;
            AppState.currentUser = null;
            AppState.currentAdmin = null;
            showToast(`Simulando Perfil CTG: ${seller.nombre}`, 'info');
            showView('view-seller-dashboard');
        } else {
            showToast('No hay CTG aprobados en el sistema para simular', 'error');
        }
    } else if (role === 'usuario') {
        // Encontrar primer usuario demo o registrado
        const user = AppState.usuarios.find(u => u.cedula === "V-87654321") || AppState.usuarios[0];
        if (user) {
            AppState.currentUser = user;
            AppState.currentSeller = null;
            AppState.currentAdmin = null;
            showToast(`Simulando Perfil Usuario: ${user.nombre}`, 'info');
            showView('view-user-dashboard');
        } else {
            // Si el usuario semilla no está registrado, lo registramos automáticamente para que funcione el switch
            const newUserSeed = {
                nombre: "Usuario Semilla Demo",
                cedula: "V-87654321",
                telefono: "0414-7654321",
                sector: "El Recreo",
                direccion: "Calle Principal",
                cargaFamiliar: []
            };
            AppState.usuarios.push(newUserSeed);
            saveState();
            AppState.currentUser = newUserSeed;
            AppState.currentSeller = null;
            AppState.currentAdmin = null;
            showToast(`Simulando Perfil Usuario: ${newUserSeed.nombre}`, 'info');
            showView('view-user-dashboard');
        }
    }
};

// Limpiar simulación por completo
window.resetAppDatabase = function() {
    if (confirm("¿Seguro que deseas reiniciar los datos de la app? Esto borrará registros, autorizaciones e historial de compras simuladas.")) {
        localStorage.removeItem('APP_GAS_STATE_V1');
        window.location.reload();
    }
};

// Exportar base de datos a JSON
window.exportDatabaseJSON = function() {
    loadState();
    const dataStr = localStorage.getItem('APP_GAS_STATE_V1');
    if (!dataStr) {
        showToast('No hay datos guardados para exportar', 'warning');
        return;
    }
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bd_app_gas_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Base de datos exportada con éxito', 'success');
};

// Importar base de datos desde JSON
window.importDatabaseJSON = function(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const json = JSON.parse(e.target.result);
            
            // Validación básica de estructura
            if (typeof json === 'object' && json !== null) {
                localStorage.setItem('APP_GAS_STATE_V1', JSON.stringify(json));
                showToast('Base de datos importada con éxito. Recargando...', 'success');
                setTimeout(() => {
                    window.location.reload();
                }, 1500);
            } else {
                showToast('Formato de archivo inválido.', 'error');
            }
        } catch (err) {
            showToast('Error al leer el archivo JSON.', 'error');
        }
    };
    reader.readAsText(file);
};

// Generar PDF consolidado general de CTG y Usuarios Registrados
window.exportAdminConsolidatedPDF = function() {
    loadState();
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    // Cabecera del PDF
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.setTextColor(37, 99, 235);
    doc.text("PDVSA GAS COMUNAL - EL VALLE", 14, 20);
    
    doc.setFontSize(12);
    doc.setTextColor(50, 50, 50);
    doc.text("REPORTE GLOBAL DE USUARIOS Y CTG REGISTRADOS", 14, 26);
    
    doc.setFontSize(9);
    doc.setTextColor(120, 120, 120);
    doc.setFont("helvetica", "normal");
    doc.text(`Fecha del Reporte: ${AppState.simTime.diaSemana} a las ${AppState.simTime.hora.toString().padStart(2,'0')}:00 (Simulada)`, 14, 32);
    
    doc.line(14, 35, 196, 35);
    
    let y = 43;
    
    // Sección 1: CTG Registrados
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(249, 115, 22); // Acento Naranja
    doc.text("1. DIRECTORIO DE CTG (COMITÉS DE TIERRA Y GAS) REGISTRADOS", 14, y);
    y += 6;
    
    // Encabezado de la tabla CTG
    doc.setFontSize(9);
    doc.setTextColor(50, 50, 50);
    doc.text("Nombre / Cédula", 14, y);
    doc.text("Teléfono", 80, y);
    doc.text("Sector", 120, y);
    doc.text("Aprobado", 170, y);
    y += 2;
    doc.line(14, y, 196, y);
    y += 5;
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(80, 80, 80);
    
    if (AppState.vendedores.length === 0) {
        doc.text("No hay personal CTG registrado en el sistema.", 14, y);
        y += 6;
    } else {
        AppState.vendedores.forEach(v => {
            if (y > 270) { doc.addPage(); y = 20; }
            doc.text(`${v.nombre} (${v.cedula})`, 14, y);
            doc.text(`${v.telefono}`, 80, y);
            doc.text(`${v.sector}`, 120, y);
            doc.text(`${v.aprobado ? 'Sí' : 'No'}`, 170, y);
            y += 5;
        });
    }
    
    y += 5;
    
    // Sección 2: Censo de Usuarios / Jefes de Hogar
    if (y > 250) { doc.addPage(); y = 20; }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(37, 99, 235); // Acento Azul
    doc.text("2. CENSO DE USUARIOS (JEFES DE HOGAR) REGISTRADOS", 14, y);
    y += 6;
    
    // Encabezado de la tabla de Usuarios
    doc.setFontSize(9);
    doc.setTextColor(50, 50, 50);
    doc.text("Nombre / Cédula", 14, y);
    doc.text("Teléfono", 80, y);
    doc.text("Sector", 120, y);
    doc.text("Carga Fam.", 170, y);
    y += 2;
    doc.line(14, y, 196, y);
    y += 5;
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(80, 80, 80);
    
    if (AppState.usuarios.length === 0) {
        doc.text("No hay usuarios registrados en el sistema.", 14, y);
        y += 6;
    } else {
        AppState.usuarios.forEach(u => {
            if (y > 270) { doc.addPage(); y = 20; }
            doc.text(`${u.nombre} (${u.cedula})`, 14, y);
            doc.text(`${u.telefono}`, 80, y);
            doc.text(`${u.sector}`, 120, y);
            const carga = u.cargaFamiliar ? u.cargaFamiliar.length : 0;
            doc.text(`${carga} pers.`, 170, y);
            y += 5;
        });
    }
    
    doc.save(`Reporte_Global_Censo_Gas_${new Date().toISOString().slice(0, 10)}.pdf`);
    showToast('Reporte PDF descargado con éxito', 'success');
};

// --- AUTO-INICIALIZACIÓN ---
document.addEventListener('DOMContentLoaded', () => {
    loadState();
    initSimulator();
    updateSectorDropdowns();
    setupAdminAddSellerListener();
    setupAdminEditSellerListener();
    showView('view-welcome');
});
