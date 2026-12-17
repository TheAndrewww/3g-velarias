// Diseño 3G: true solo con el interruptor encendido (html[data-diseno="3g"], lo pone /admin/diseno-3g/diseno-3g.js).
// Apagado, el panel funciona y se ve exactamente como siempre; encendido, la parte visual la dibuja G3A (diseno-3g/admin-3g.js).
const G3_ON = !!(window.G3 && typeof window.G3.activo === 'function' && window.G3.activo() && window.G3A);
// Si el interruptor quedó encendido pero no cargó el paquete, se regresa al diseño de siempre (nunca una mezcla).
if (!G3_ON && document.documentElement.getAttribute('data-diseno') === '3g') document.documentElement.removeAttribute('data-diseno');

let currentTab = 'residential'; // 'residential' or 'industrial'
let editProjectId = null; // Track the DB ID if we are editing
let projects = { residentialProjects: [], industrialProjects: [] };

let currentImages = []; // Array of mixed types: (String | File)
let map = null; // Leaflet map instance
let marker = null; // Map marker
let sortable = null; // Sortable instance for images

// Search & Filter state
let searchTerm = '';
let categoryFilter = '';

// DOM Elements
const modal = document.getElementById('modal');
const modalContent = document.getElementById('modal-content');
const form = document.getElementById('projectForm');
const grid = document.getElementById('projects-grid');
const imageInput = document.getElementById('imageInput');
const gallery = document.getElementById('image-gallery');
const industrialFields = document.getElementById('industrial-fields');
const searchInput = document.getElementById(G3_ON ? 'g3-buscar' : 'search-input');
const categoryFilterSelect = document.getElementById('category-filter');
const emptyState = document.getElementById('empty-state');
const projectCount = document.getElementById('project-count');

// Categories
const CATEGORIES = {
    residential: ['pergola', 'terraza', 'cochera', 'jardin', 'otro'],
    industrial: ['estacionamiento', 'comercial', 'escuela', 'deportivo', 'industrial']
};

// --- Initialization ---
document.addEventListener('DOMContentLoaded', async () => {
    // Diseño 3G: si la vista nueva fallara al armarse, el arranque de siempre sigue (lista, fotos, filtros, mapa, salir).
    if (G3_ON) { try { G3A.iniciar(); } catch (err) { console.error('Diseño 3G: no se pudo armar la vista nueva', err); } }
    await loadConfig();
    fetchProjects(true);
    setupImageHandlers();
    setupSearchAndFilters();
    initMap();
    setupLogout();
});

// Load configuration from backend
async function loadConfig() {
    try {
        const res = await fetch('/api/config');
        const config = await res.json();
        window.FRONTEND_URL = config.frontendUrl || 'http://localhost:5173';
    } catch (error) {
        console.error('Error loading config:', error);
        window.FRONTEND_URL = 'http://localhost:5173';
    }

    // Initialize the view website button with correct URL
    const viewWebsiteBtn = document.getElementById('view-website-btn');
    if (viewWebsiteBtn) {
        viewWebsiteBtn.href = window.FRONTEND_URL + '/residencial/';
    }
    if (G3_ON) G3A.actualizarSitio();
}

// Hacer switchTab global para onclick en HTML
window.switchTab = function (tab) {
    currentTab = tab;

    // Update Theme
    const logo = document.getElementById('admin-logo');
    const viewWebsiteBtn = document.getElementById('view-website-btn');

    if (tab === 'industrial') {
        if (!G3_ON) document.body.classList.add('dark-theme'); // con Diseño 3G el tema lo decide el interruptor de tema
        logo.src = '/admin/assets/Logo-sin-salmo.svg';
        viewWebsiteBtn.href = window.FRONTEND_URL + '/industrial/';
    } else {
        document.body.classList.remove('dark-theme');
        logo.src = '/admin/assets/residencial/logo.svg';
        viewWebsiteBtn.href = window.FRONTEND_URL + '/residencial/';
    }

    // Update Tabs UI
    document.getElementById('tab-residential').className = tab === 'residential'
        ? 'px-6 py-3 font-semibold text-red-600 border-b-2 border-red-600 focus:outline-none transition'
        : 'px-6 py-3 font-semibold text-gray-500 hover:text-red-500 focus:outline-none transition';

    document.getElementById('tab-industrial').className = tab === 'industrial'
        ? 'px-6 py-3 font-semibold text-red-600 border-b-2 border-red-600 focus:outline-none transition'
        : 'px-6 py-3 font-semibold text-gray-500 hover:text-red-500 focus:outline-none transition';

    document.getElementById('section-title').innerText = tab === 'residential' ? 'Proyectos Residenciales' : 'Proyectos Industriales';

    // Update category filter options
    updateCategoryFilter();

    // Clear category filter when switching tabs
    categoryFilter = '';
    categoryFilterSelect.value = '';

    if (G3_ON) G3A.alCambiarPestana();
    renderProjects();
}

// --- API Calls ---

// Helper to handle authentication errors
function handleAuthError(error) {
    if (error.requiresLogin) {
        if (G3_ON) {
            G3A.aviso('Tu sesión terminó. Te llevamos a la pantalla de entrada…', 'aviso');
            setTimeout(() => { window.location.href = '/admin/login'; }, 1800);
            return;
        }
        alert('Tu sesión ha expirado. Redirigiendo al login...');
        window.location.href = '/admin/login';
    }
}

// Enlaces del menú de Dirección. No se aceptan destinos externos ni se guarda la ficha.
function abrirObraDeDireccion() {
    let folio = location.hash;
    try {
        const previo = sessionStorage.getItem('obra-direccion');
        sessionStorage.removeItem('obra-direccion');
        const pedido = JSON.parse(previo);
        if (!folio && pedido && Date.now() - pedido.ts < 600000) folio = pedido.folio;
    } catch { /* El enlace directo también funciona sin sessionStorage. */ }
    const partes = /^#obra\/(residential|industrial)\/([1-9]\d{0,9})$/.exec(folio);
    if (!partes) return;
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    const tipo = partes[1];
    const id = Number(partes[2]);
    if (!projects[tipo + 'Projects'].some((p) => p.id === id)) {
        const mensaje = 'Esta obra ya no figura en el catálogo. Actualiza los pendientes de Dirección.';
        if (G3_ON) G3A.aviso(mensaje, 'info');
        else alert(mensaje);
        return;
    }
    if (currentTab !== tipo) window.switchTab(tipo);
    window.editProject(id);
}

async function fetchProjects(inicio = false) {
    try {
        const res = await fetch('/api/projects', {
            credentials: 'include'
        });

        if (res.status === 401) {
            const data = await res.json();
            handleAuthError(data);
            return;
        }

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        projects = await res.json();
        renderProjects();
        if (inicio) abrirObraDeDireccion();
    } catch (err) {
        console.error('Error fetching projects:', err);
        if (G3_ON) { G3A.errorCarga(); return; }
        alert('Error conectando con el servidor. Asegúrate de ejecutar "npm start".');
    }
}

// Compress image if >10MB (Cloudinary free tier limit)
async function compressImageIfNeeded(file) {
    const maxSizeMB = 10;
    const fileSizeMB = file.size / 1024 / 1024;

    if (fileSizeMB <= maxSizeMB) {
        return file; // No compression needed
    }

    console.log(`🗜️ Compressing ${file.name} from ${fileSizeMB.toFixed(1)}MB...`);

    const options = {
        maxSizeMB: 9.5, // Target size slightly below 10MB limit
        maxWidthOrHeight: 4096, // Max dimension (4K resolution)
        useWebWorker: true,
        fileType: file.type, // Keep original format
        initialQuality: 0.85 // Good quality (0-1 scale)
    };

    try {
        const compressedBlob = await imageCompression(file, options);

        // Convert Blob back to File with original filename
        const compressedFile = new File([compressedBlob], file.name, {
            type: compressedBlob.type || file.type,
            lastModified: Date.now()
        });

        const compressedSizeMB = compressedFile.size / 1024 / 1024;
        console.log(`✅ Compressed to ${compressedSizeMB.toFixed(1)}MB (${((1 - compressedFile.size / file.size) * 100).toFixed(0)}% reduction)`);
        return compressedFile;
    } catch (error) {
        console.error('Compression failed:', error);
        throw new Error(`Error comprimiendo ${file.name}: ${error.message}`);
    }
}

// Show/hide upload progress modal
function showUploadProgress() {
    document.getElementById('upload-progress-modal').classList.remove('hidden');
}

window.hideUploadProgress = function () {
    document.getElementById('upload-progress-modal').classList.add('hidden');
    // Reset close button visibility
    document.getElementById('close-upload-modal-btn').classList.add('hidden');
}

function updateUploadProgress(current, total, fileName, status) {
    if (G3_ON) return G3A.progresoSubida(current, total, fileName, status);
    const percent = Math.round((current / total) * 100);
    document.getElementById('upload-progress-bar').style.width = `${percent}%`;
    document.getElementById('upload-progress-text').textContent = `${current} / ${total}`;
    document.getElementById('upload-current-status').textContent =
        status === 'compressing' ? `🗜️ Comprimiendo: ${fileName}` :
            status === 'uploading' ? `📤 Subiendo: ${fileName}` :
                status === 'success' ? `✅ ${fileName}` :
                    status === 'error' ? `❌ ${fileName}` :
                        'Preparando...';
}

function addUploadItem(fileName, status) {
    if (G3_ON) return G3A.agregarSubida(fileName, status);
    const list = document.getElementById('upload-progress-list');
    const item = document.createElement('div');
    item.id = `upload-item-${fileName}`;
    item.className = 'flex items-center gap-2 p-2 bg-gray-50 rounded';
    item.innerHTML = `
        <span class="text-2xl">${status === 'pending' ? '⏳' : status === 'uploading' ? '📤' : status === 'success' ? '✅' : '❌'}</span>
        <span class="text-sm text-gray-700 flex-1 truncate">${fileName}</span>
        <span class="text-xs text-gray-500">${status === 'pending' ? 'Esperando...' : status === 'uploading' ? 'Subiendo...' : status === 'success' ? 'Completado' : 'Error'}</span>
    `;
    list.appendChild(item);
}

function updateUploadItem(fileName, status, message = '') {
    if (G3_ON) return G3A.actualizarSubida(fileName, status, message);
    const item = document.getElementById(`upload-item-${fileName}`);
    if (item) {
        item.innerHTML = `
            <span class="text-2xl">${status === 'compressing' ? '🗜️' :
                status === 'uploading' ? '📤' :
                    status === 'success' ? '✅' :
                        '❌'
            }</span>
            <span class="text-sm text-gray-700 flex-1 truncate">${fileName}</span>
            <span class="text-xs ${status === 'error' ? 'text-red-600' : 'text-gray-500'}">${status === 'compressing' ? message || 'Comprimiendo...' :
                status === 'uploading' ? 'Subiendo...' :
                    status === 'success' ? 'Completado' :
                        message || 'Error'
            }</span>
        `;
    }
}

async function saveProject(e) {
    e.preventDefault();

    // Separate currentImages into:
    // 1. Files to upload
    // 2. Existing paths (strings) to keep
    const filesToUpload = currentImages.filter(item => item instanceof File);
    const existingPaths = currentImages.filter(item => typeof item === 'string');

    let uploadedPaths = [];

    // 1. Upload new files ONE BY ONE with visual feedback and auto-compression
    if (filesToUpload.length > 0) {
        showUploadProgress();
        document.getElementById('upload-progress-list').innerHTML = '';

        // Add all files to the list as pending
        filesToUpload.forEach(file => addUploadItem(file.name, 'pending'));

        let successCount = 0;
        let errorCount = 0;
        let compressedCount = 0;

        for (let i = 0; i < filesToUpload.length; i++) {
            const file = filesToUpload[i];
            const fileSizeMB = (file.size / 1024 / 1024).toFixed(1);
            let fileToUpload = file;

            try {
                // Step 1: Compress if needed (>10MB)
                if (file.size > 10 * 1024 * 1024) {
                    updateUploadProgress(i, filesToUpload.length, file.name, 'compressing');
                    updateUploadItem(file.name, 'compressing', `${fileSizeMB}MB → Comprimiendo...`);

                    fileToUpload = await compressImageIfNeeded(file);
                    const compressedSizeMB = (fileToUpload.size / 1024 / 1024).toFixed(1);
                    compressedCount++;

                    updateUploadItem(file.name, 'compressing', `${fileSizeMB}MB → ${compressedSizeMB}MB`);
                }

                // Step 2: Upload to Cloudinary
                updateUploadProgress(i, filesToUpload.length, file.name, 'uploading');
                updateUploadItem(file.name, 'uploading');

                const formData = new FormData();
                formData.append('images', fileToUpload);

                const uploadRes = await fetch(`/api/upload?type=${currentTab}`, {
                    method: 'POST',
                    body: formData,
                    credentials: 'include'
                });

                if (!uploadRes.ok) {
                    const error = await uploadRes.json();
                    const errorMsg = error.error || `HTTP ${uploadRes.status}`;
                    updateUploadItem(file.name, 'error', errorMsg.substring(0, 50));
                    errorCount++;
                    continue; // Skip this file, continue with others
                }

                const uploadData = await uploadRes.json();
                if (!uploadData.success) {
                    updateUploadItem(file.name, 'error', uploadData.error.substring(0, 50));
                    errorCount++;
                    continue;
                }

                // Success! Add the uploaded path
                uploadedPaths.push(...uploadData.paths);
                updateUploadItem(file.name, 'success');
                updateUploadProgress(i + 1, filesToUpload.length, file.name, 'success');
                successCount++;

            } catch (fileError) {
                console.error('Upload error:', fileError);
                updateUploadItem(file.name, 'error', 'Error de red');
                errorCount++;
            }
        }

        // Show final summary
        if (G3_ON) G3A.resumenSubida(successCount, errorCount, compressedCount, filesToUpload.length);
        else updateUploadProgress(
            filesToUpload.length,
            filesToUpload.length,
            `✅ ${successCount} exitosas${compressedCount > 0 ? ` (🗜️ ${compressedCount} comprimidas)` : ''}, ❌ ${errorCount} errores`,
            errorCount === 0 ? 'success' : 'error'
        );

        // Show close button
        document.getElementById('close-upload-modal-btn').classList.remove('hidden');

        // Auto-hide after 2 seconds if all successful
        if (errorCount === 0) {
            setTimeout(() => hideUploadProgress(), 2000);
        }
        // If there were errors, keep modal open so user can manually close and review
    }

    // Combine paths
    const finalImages = [...existingPaths, ...uploadedPaths];

    if (finalImages.length === 0) {
        if (G3_ON) { G3A.aviso('Agrega al menos una foto antes de guardar la obra.', 'mal'); return; }
        alert('Por favor agrega al menos una imagen');
        return;
    }

    try {
        const formEntries = new FormData(e.target);
        const newProject = {
            category: formEntries.get('category'),
            title: formEntries.get('title'),
            location: formEntries.get('location'),
            area: formEntries.get('area'),
            duration: formEntries.get('duration'),
            description: formEntries.get('description'),
            image: finalImages[0], // Primary thumbnail
            images: finalImages
        };

        if (currentTab === 'industrial') {
            const lat = parseFloat(formEntries.get('lat'));
            const lng = parseFloat(formEntries.get('lng'));
            if (!isNaN(lat) && !isNaN(lng)) {
                newProject.coordinates = [lat, lng];
            }
            newProject.showInGlobe = document.getElementById('showInGlobe').checked;
        }

        const url = editProjectId !== null
            ? `/api/projects/${editProjectId}?type=${currentTab}`
            : `/api/projects?type=${currentTab}`;
        const method = editProjectId !== null ? 'PUT' : 'POST';

        const saveRes = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newProject),
            credentials: 'include'
        });

        if (!saveRes.ok) {
            const error = await saveRes.json();
            throw new Error(error.error || `HTTP ${saveRes.status}`);
        }

        const saveData = await saveRes.json();
        if (saveData.success) {
            closeModal();
            fetchProjects();
            if (G3_ON) G3A.aviso(editProjectId !== null ? `Cambios guardados en «${newProject.title}».` : `Obra guardada: «${newProject.title}». Ya sale en el sitio.`, 'ok');
            else alert(editProjectId !== null ? '¡Proyecto actualizado!' : '¡Proyecto guardado!');
        }
    } catch (err) {
        console.error('Error:', err);
        if (G3_ON) G3A.aviso('No se pudo guardar la obra: ' + err.message, 'mal');
        else alert('Hubo un error al guardar: ' + err.message);
    }
}

form.addEventListener('submit', saveProject);

window.deleteProject = async function (projectId) {
    const g3Obra = G3_ON ? G3A.buscarObra(projectId) : null;
    if (G3_ON) {
        if (!(await G3A.confirmarBorrado(projectId))) return;
    } else if (!confirm('¿Estás seguro de eliminar este proyecto?')) return;

    try {
        const res = await fetch(`/api/projects/${projectId}?type=${currentTab}`, {
            method: 'DELETE',
            credentials: 'include'
        });
        if (!res.ok) {
            const error = await res.json();
            throw new Error(error.error || `HTTP ${res.status}`);
        }
        if (G3_ON) G3A.alBorrar(projectId, g3Obra && g3Obra.title);
        fetchProjects();
        if (!G3_ON) alert('¡Proyecto eliminado!');
    } catch (err) {
        if (G3_ON) G3A.aviso('No se pudo eliminar la obra: ' + err.message, 'mal');
        else alert('Error al eliminar: ' + err.message);
    }
}

window.toggleGlobeVisibility = async function (projectId, toggleEl) {
    const list = currentTab === 'residential' ? projects.residentialProjects : projects.industrialProjects;
    const project = list.find(p => p.id === projectId);
    if (!project) return;

    const originalState = project.showInGlobe !== false;
    const newState = toggleEl.checked;

    // Optimistic UI update
    project.showInGlobe = newState;

    try {
        const res = await fetch(`/api/projects/${projectId}?type=${currentTab}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ showInGlobe: newState }),
            credentials: 'include'
        });

        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }
        // Successfully updated on server
        if (G3_ON) G3A.aviso(newState ? `«${project.title}» ya sale en el globo 3D.` : `«${project.title}» ya no sale en el globo 3D.`, 'ok');
    } catch (err) {
        console.error('Error toggling visibility:', err);
        // Revert on failure
        project.showInGlobe = originalState;
        toggleEl.checked = originalState;
        if (G3_ON) G3A.aviso('No se pudo cambiar si sale en el globo. Intenta de nuevo.', 'mal');
        else alert('Error al cambiar la visibilidad. Intente de nuevo.');
    }
}

// --- Rendering ---

function renderProjects() {
    if (G3_ON) {
        const g3Lista = currentTab === 'residential' ? projects.residentialProjects : projects.industrialProjects;
        return G3A.pintarObras(g3Lista, filterProjects(g3Lista));
    }
    grid.innerHTML = '';
    const list = currentTab === 'residential' ? projects.residentialProjects : projects.industrialProjects;
    const filteredList = filterProjects(list);

    // Update project count
    projectCount.textContent = `${filteredList.length} proyecto${filteredList.length !== 1 ? 's' : ''}`;

    // Show empty state if no projects match filters
    if (filteredList.length === 0) {
        grid.classList.add('hidden');
        emptyState.classList.remove('hidden');
        return;
    } else {
        grid.classList.remove('hidden');
        emptyState.classList.add('hidden');
    }

    filteredList.forEach((project) => {
        // Find original index in unfiltered list
        const index = list.indexOf(project);
        // Handle path fix for display (admin is in /admin, images are in ../images)
        // If image path starts with 'http', leave it. If it starts with 'images/', add '../' if not present?
        // Actually, for the admin panel to show images, we might need a route to serve the ../images folder or just use relative paths.
        // Since we serve static from 'public', we probably can't see ../images easily unless we map it in express.
        // Let's rely on the image serving we haven't set up yet? 
        // Wait, standard `express.static` in server.js serves `public`. We need another static for `../images`.

        const card = document.createElement('div');
        card.className = 'bg-white rounded-xl shadow-sm hover:shadow-md transition overflow-hidden border border-gray-100 group cursor-pointer';
        card.onclick = () => editProject(project.id);

        let imgDisplayUrl = project.image;
        if (!imgDisplayUrl.startsWith('http')) {
            // It's a local path like "/images/proyectos/..." or "../images/..."
            // Server serves images at /images/
            imgDisplayUrl = imgDisplayUrl.replace(/^\.\.\//, '/').replace(/^images\//, '/images/');
        }

        let globeToggleHtml = '';
        if (currentTab === 'industrial' && project.coordinates && project.coordinates.length === 2) {
            const isChecked = project.showInGlobe !== false ? 'checked' : '';
            globeToggleHtml = `
                <div class="mt-3 pt-3 border-t border-gray-100 flex items-center justify-between" onclick="event.stopPropagation()">
                    <span class="text-xs text-gray-500 font-medium flex items-center gap-1">
                        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-trazo="3g"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5" stroke="currentColor" stroke-width="2.3"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5" stroke="currentColor" stroke-width="2.3"/></svg>
                        Globo 3D
                    </span>
                    <div class="relative inline-block w-10 mr-2 align-middle select-none transition duration-200 ease-in">
                        <input type="checkbox" name="toggle" id="toggle-${project.id}" class="toggle-checkbox absolute block w-5 h-5 rounded-full bg-white border-4 appearance-none cursor-pointer z-10 top-0 transition-transform duration-200" ${isChecked} onchange="toggleGlobeVisibility(${project.id}, this)">
                        <label for="toggle-${project.id}" class="toggle-label block overflow-hidden h-5 rounded-full bg-gray-300 cursor-pointer"></label>
                    </div>
                </div>
            `;
        }

        card.innerHTML = `
            <div class="relative h-48 overflow-hidden">
                <img src="${imgDisplayUrl}" alt="${project.title}" class="w-full h-full object-cover transition duration-500 group-hover:scale-105" onerror="this.src='https://placehold.co/400x300?text=Sin+Imagen'">
                <div class="category-badge absolute top-2 right-2 bg-white/90 backdrop-blur-sm px-2 py-1 rounded text-xs font-bold uppercase tracking-wider text-gray-700">
                    ${project.category}
                </div>
            </div>
            <div class="p-5 flex flex-col h-[calc(100%-12rem)]">
                <div>
                    <h3 class="font-bold text-lg text-gray-800 mb-1 leading-tight">${project.title}</h3>
                    <p class="text-sm text-gray-500 mb-4 flex items-center gap-1">
                        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-trazo="3g"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3" stroke="var(--g3-icono-detalle,var(--g3-primario,#be202e))" stroke-width="2.3" fill="var(--g3-icono-detalle,var(--g3-primario,#be202e))"/></svg>
                        ${project.location}
                    </p>
                </div>

                <div class="mt-auto">
                    <div class="flex justify-between items-center pt-4 border-t border-gray-100">
                        <span class="text-xs font-medium bg-gray-100 text-gray-600 px-2 py-1 rounded">${project.area}</span>
                        <div class="flex gap-2">
                            <button onclick="editProject(${project.id})" class="hidden">Editar</button>
                            <button onclick="event.stopPropagation(); deleteProject(${project.id})" class="text-red-500 hover:text-red-700 text-sm font-medium hover:underline">Eliminar</button>
                        </div>
                    </div>
                    ${globeToggleHtml}
                </div>
            </div>
        `;
        grid.appendChild(card);
    });
}

// --- Modal & Form Logic ---

window.editProject = function (projectId) {
    editProjectId = projectId;
    const list = currentTab === 'residential' ? projects.residentialProjects : projects.industrialProjects;
    const project = list.find(p => p.id === projectId);

    openModal(true); // true = editing mode

    // Fill form
    form.querySelector('[name="title"]').value = project.title;
    form.querySelector('[name="location"]').value = project.location;
    form.querySelector('[name="category"]').value = project.category;
    form.querySelector('[name="area"]').value = project.area;
    form.querySelector('[name="duration"]').value = project.duration;
    form.querySelector('[name="description"]').value = project.description;

    if (currentTab === 'industrial') {
        if (project.coordinates) {
            form.querySelector('[name="lat"]').value = project.coordinates[0];
            form.querySelector('[name="lng"]').value = project.coordinates[1];

            // Update map marker after modal is visible
            setTimeout(() => {
                updateMapMarker();
            }, 400);
        }
        document.getElementById('showInGlobe').checked = project.showInGlobe !== false;
    }

    // Load existing images
    currentImages = [];
    if (project.images && project.images.length > 0) {
        currentImages = [...project.images];
    } else if (project.image) {
        currentImages = [project.image];
    }
    renderGallery();
}

// Hacer openModal global para onclick en HTML
window.openModal = function (isEdit = false) {
    if (!isEdit) {
        editProjectId = null;
        form.reset();
        currentImages = [];
        renderGallery();

        // Reset modal title and button text
        document.querySelector('#modal h3').textContent = 'Agregar Nuevo Proyecto';
        document.querySelector('#projectForm button[type="submit"]').textContent = 'Guardar Proyecto';
    } else {
        document.querySelector('#modal h3').textContent = 'Editar Proyecto';
        document.querySelector('#projectForm button[type="submit"]').textContent = 'Actualizar Proyecto';
    }
    // Populate categories
    const select = document.querySelector('select[name="category"]');
    select.innerHTML = '';
    CATEGORIES[currentTab].forEach(cat => {
        const option = document.createElement('option');
        option.value = cat;
        option.textContent = cat.charAt(0).toUpperCase() + cat.slice(1);
        select.appendChild(option);
    });

    // Toggle fields
    if (currentTab === 'industrial') {
        industrialFields.classList.remove('hidden');
        // Reinitialize map when showing industrial fields
        setTimeout(() => {
            if (map) {
                map.invalidateSize();
            }
        }, 300);
    } else {
        industrialFields.classList.add('hidden');
    }

    if (G3_ON) G3A.alAbrir(isEdit);
    modal.classList.remove('hidden');
    // Small delay for transition
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        modalContent.classList.remove('scale-95');
    }, 10);
}

// Hacer closeModal global para onclick en HTML
window.closeModal = function () {
    if (G3_ON) G3A.alCerrar();
    modal.classList.add('opacity-0');
    modalContent.classList.add('scale-95');
    setTimeout(() => {
        modal.classList.add('hidden');
        form.reset();
        currentImages = [];
        renderGallery();
    }, 300);
}

// Close on outside click
modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
});

// --- Gallery Logic ---

function setupImageHandlers() {
    imageInput.addEventListener('change', (e) => {
        const files = Array.from(e.target.files);
        if (files.length > 0) {
            currentImages.push(...files);
            renderGallery();
            imageInput.value = ''; // Reset to allow adding same file again
        }
    });
}

function renderGallery() {
    if (G3_ON) return G3A.pintarGaleria();
    gallery.innerHTML = '';

    currentImages.forEach((item, index) => {
        const div = document.createElement('div');
        div.className = 'relative group h-24 rounded-lg overflow-hidden shadow-sm border-2 draggable-image ' +
            (index === 0 ? 'border-red-500' : 'border-gray-200');

        let src = '';
        if (item instanceof File) {
            src = URL.createObjectURL(item);
        } else {
            // String URL
            src = item;
            if (!src.startsWith('http')) {
                // Convert to absolute path served by backend
                src = src.replace(/^\.\.\//, '/').replace(/^images\//, '/images/');
            }
        }

        div.innerHTML = `
            <img src="${src}" class="w-full h-full object-cover">
            ${index === 0 ? '<div class="absolute top-1 left-1 bg-red-600 text-white text-xs px-2 py-0.5 rounded font-semibold z-10">Principal</div>' : ''}
            <button type="button" onclick="event.stopPropagation(); removeImage(${index})" class="absolute top-1 right-1 bg-red-600 text-white rounded-full p-1 shadow-md hover:bg-red-700 transition opacity-80 group-hover:opacity-100 z-10">
                <svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-trazo="3g"><path d="M18 6 6 18"/><path d="m6 6 12 12" stroke="currentColor" stroke-width="2.3"/></svg>
            </button>
            <div class="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-20 transition flex items-center justify-center pointer-events-none">
                <svg class="w-6 h-6 text-white opacity-0 group-hover:opacity-100 transition" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-trazo="3g"><path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4" stroke="var(--g3-icono-detalle,var(--g3-primario,#be202e))" stroke-width="2.3"/><path d="M7 4v16" stroke="var(--g3-icono-detalle,var(--g3-primario,#be202e))" stroke-width="2.3"/></svg>
            </div>
        `;
        gallery.appendChild(div);
    });

    // Add "+" Button
    const addBtn = document.createElement('div');
    addBtn.className = 'add-image-btn flex items-center justify-center h-24 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 hover:border-red-400 transition text-gray-400 hover:text-red-500';
    addBtn.innerHTML = `
        <div class="text-center">
            <svg class="w-8 h-8 mx-auto mb-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-trazo="3g"><path d="M5 12h14"/><path d="M12 5v14" stroke="currentColor" stroke-width="2.3"/></svg>
            <span class="text-xs">Agregar</span>
        </div>
    `;
    addBtn.onclick = () => imageInput.click();
    gallery.appendChild(addBtn);

    // Initialize drag & drop
    setupImageDragDrop();
}

// Make removeImage global for onclick access
window.removeImage = function (index) {
    currentImages.splice(index, 1);
    renderGallery();
};

// --- Search & Filter Functionality ---

function setupSearchAndFilters() {
    // Search input
    searchInput.addEventListener('input', (e) => {
        searchTerm = e.target.value.toLowerCase();
        renderProjects();
    });

    // Category filter
    categoryFilterSelect.addEventListener('change', (e) => {
        categoryFilter = e.target.value;
        renderProjects();
    });

    // Update category filter options when tab changes
    updateCategoryFilter();
}

function updateCategoryFilter() {
    categoryFilterSelect.innerHTML = '<option value="">Todas las categorías</option>';
    CATEGORIES[currentTab].forEach(cat => {
        const option = document.createElement('option');
        option.value = cat;
        option.textContent = cat.charAt(0).toUpperCase() + cat.slice(1);
        categoryFilterSelect.appendChild(option);
    });
}

window.clearFilters = function () {
    if (G3_ON) G3A.limpiar();
    searchTerm = '';
    categoryFilter = '';
    searchInput.value = '';
    categoryFilterSelect.value = '';
    renderProjects();
};

function filterProjects(projectsList) {
    return projectsList.filter(project => {
        // Search filter
        const matchesSearch = !searchTerm ||
            project.title.toLowerCase().includes(searchTerm) ||
            project.location.toLowerCase().includes(searchTerm) ||
            project.description.toLowerCase().includes(searchTerm);

        // Category filter
        const matchesCategory = !categoryFilter || project.category === categoryFilter;

        // Diseño 3G: filtro extra "Solo incompletas" (apagado siempre pasa)
        const matchesG3 = !G3_ON || G3A.pasaFiltroExtra(project);

        return matchesSearch && matchesCategory && matchesG3;
    });
}

// --- Map Functionality ---

function initMap() {
    // Initialize Leaflet map centered on Mexico
    if (!document.getElementById('map')) return;

    map = L.map('map').setView([23.6345, -102.5528], 5);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors'
    }).addTo(map);

    // Listen to coordinate inputs
    const latInput = document.getElementById('lat-input');
    const lngInput = document.getElementById('lng-input');

    if (latInput && lngInput) {
        latInput.addEventListener('input', updateMapMarker);
        lngInput.addEventListener('input', updateMapMarker);
    }
}

function updateMapMarker() {
    if (!map) return;

    const latInput = document.getElementById('lat-input');
    const lngInput = document.getElementById('lng-input');

    const lat = parseFloat(latInput.value);
    const lng = parseFloat(lngInput.value);

    if (!isNaN(lat) && !isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        // Remove old marker
        if (marker) {
            map.removeLayer(marker);
        }

        // Add new marker
        marker = L.marker([lat, lng]).addTo(map);
        map.setView([lat, lng], 12);
    }
}

// --- Drag & Drop for Images ---

function setupImageDragDrop() {
    if (!sortable && gallery) {
        sortable = new Sortable(gallery, {
            animation: 150,
            ghostClass: 'sortable-ghost',
            filter: '.add-image-btn',
            onEnd: function (evt) {
                // Reorder the currentImages array
                const movedItem = currentImages.splice(evt.oldIndex, 1)[0];
                currentImages.splice(evt.newIndex, 0, movedItem);
                renderGallery();
            }
        });
    }
}

// --- Logout Functionality ---

function setupLogout() {
    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', async () => {
            if (!confirm('¿Estás seguro de que quieres cerrar sesión?')) return;
            await logout();
        });
    }
    // Diseño 3G: el botón "Cerrar sesión" de la barra nueva pregunta con su propia ventana y hace lo mismo.
    const g3Salir = document.getElementById('g3-salir');
    if (G3_ON && g3Salir) {
        g3Salir.addEventListener('click', async () => {
            if (!(await G3A.confirmarSalida())) return;
            await logout();
        });
    }
}

async function logout() {
    try {
        const res = await fetch('/api/logout', {
            method: 'POST',
            credentials: 'include'
        });

        if (res.ok) {
            window.location.href = '/admin/login';
        } else if (G3_ON) {
            G3A.aviso('No se pudo cerrar la sesión. Intenta de nuevo.', 'mal');
        } else {
            alert('Error al cerrar sesión');
        }
    } catch (err) {
        console.error('Error during logout:', err);
        if (G3_ON) G3A.aviso('No se pudo cerrar la sesión: no hay conexión con el servidor.', 'mal');
        else alert('Error al cerrar sesión');
    }
}
