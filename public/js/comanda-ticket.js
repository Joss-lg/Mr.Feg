/**
 * comanda-ticket.js
 * Manejo del ticket: agregar/quitar/editar líneas, cantidades y totales.
 * Usa el estado compartido de comanda-core.js (ticketSubtotal, itemActivo,
 * contadorItems, tiempoGlobal, gramajePendiente, descuentoPorcentaje,
 * promocion2x1Activa, comboActivo, etc.) y expone funciones que otros
 * módulos también necesitan:
 *   - window.calcularDescuento2x1Monto / window.calcularDescuentoComboMonto
 *     (usadas también por comanda-core.js y comanda-promociones.js)
 *   - window._insertarItemEnTicket (usada por comanda-gramaje.js)
 *   - window.actualizarTotales (usada por comanda-gramaje.js,
 *     comanda-promociones.js y comanda-capitan-traspaso.js)
 */
(function () {
    const listaTicket = document.getElementById('listaTicket');
    const estadoVacio = document.getElementById('estadoVacio');
    const barraModificadores = document.getElementById('barraModificadores');
    const contenedorBotonesModificadores = document.getElementById('contenedorBotonesModificadores');

    // Cada 2 unidades del mismo platillo (mismo producto, mismos mods,
    // gramaje y tiempo, que es como ya se agrupan en el ticket), la
    // segunda sale gratis. Se recalcula en cada actualizarTotales(),
    // así que si el mesero agrega/quita productos después de activar
    // la promo, el monto se ajusta solo.
    window.calcularDescuento2x1Monto = function () {
        if (!promocion2x1Activa) return 0;
        let monto = 0;
        document.querySelectorAll('#listaTicket .ticket-item').forEach(item => {
            const cantidad = parseInt(item.dataset.cantidad, 10) || 0;
            const precio = parseFloat(item.dataset.precio) || 0;
            const pares = Math.floor(cantidad / 2);
            monto += pares * precio;
        });
        return monto;
    };

    // El combo se aplica UNA sola vez (no por sets repetidos) y solo si
    // el ticket tiene, ahora mismo, al menos 1 unidad de CADA producto
    // vinculado a la promo.
    window.calcularDescuentoComboMonto = function () {
        if (!comboActivo || comboProductoIds.length === 0) return 0;
        const idsEnTicket = new Set();
        document.querySelectorAll('#listaTicket .ticket-item').forEach(item => {
            idsEnTicket.add(parseInt(item.dataset.productoId, 10));
        });
        const completo = comboProductoIds.every(id => idsEnTicket.has(id));
        return completo ? comboMonto : 0;
    };

    // Punto de entrada al hacer clic en una tarjeta del menú. Si el
    // producto se vende por peso, NO se agrega directo: se abre el modal
    // de Gramaje (comanda-gramaje.js) y la línea se crea hasta que el
    // mesero confirma el peso, ya con el precio calculado.
   // Punto de entrada al hacer clic en una tarjeta del menú o desde el modal de variantes.
    window.agregarAlTicket = function (idOrObj, nombreOrVariante, precioOriginal, categoriaOriginal, arrayModificadores = [], sePorPesoOriginal = false, precioPor100gOriginal = 0) {
        
        let id, nombre, precio, categoria, sePorPeso, precioPor100g;
        let varianteId = null;

        // Si el primer parámetro es un objeto, viene del nuevo flujo con variantes
        if (typeof idOrObj === 'object' && idOrObj !== null) {
            const prod = idOrObj;
            const variante = nombreOrVariante; // El segundo parámetro es la variante elegida

            id = prod.id;
            precio = parseFloat(prod.precio || 0);
            categoria = prod.categoria ? prod.categoria.nombre : (prod.categoria_id || 'Menú');
            sePorPeso = !!prod.se_vende_por_peso;
            precioPor100g = parseFloat(prod.precio_por_100g || 0);
            nombre = prod.nombre;

            // Si el cliente eligió un tamaño específico (Variante)
            if (variante) {
                nombre = `${prod.nombre} (${variante.nombre})`; // Ej: Alitas (10pz)
                precio = parseFloat(variante.precio || 0);
                varianteId = variante.id;
            }
        } else {
            // Flujo legacy (parámetros sueltos) por si otros scripts aún lo usan
            id = idOrObj;
            nombre = nombreOrVariante;
            precio = parseFloat(precioOriginal || 0);
            categoria = categoriaOriginal;
            sePorPeso = sePorPesoOriginal;
            precioPor100g = precioPor100gOriginal;
        }

        cambiarTab('nueva-orden', document.getElementById('btn-tab-nueva-orden'));

        if (sePorPeso) {
            abrirModalGramajeNuevo(id, nombre, categoria, arrayModificadores, precioPor100g);
            return;
        }

        _insertarItemEnTicket({
            id, 
            nombre,
            precioUnitario: precio,
            categoria,
            arrayModificadores,
            sePorPeso: false,
            precioPor100g: 0,
            gramaje: gramajePendiente,
            varianteId // Pasamos el ID del tamaño para que no se agrupen diferentes presentaciones
        });

        if (gramajePendiente) { 
            gramajePendiente = null; 
            const indicador = document.getElementById('indicador-gramaje-pendiente');
            if (indicador) indicador.classList.add('hidden'); 
        }
    };

    // Inserta (o agrupa) una línea en el ticket.
    // Inserta (o agrupa) una línea en el ticket.
    window._insertarItemEnTicket = function ({ id, nombre, precioUnitario, categoria, arrayModificadores, sePorPeso, precioPor100g, gramaje, varianteId = null, esPremioLealtad = false, sellosCanjeados = 0, clienteId = null }) {
        estadoVacio.classList.add('hidden');

        const modsString = JSON.stringify(arrayModificadores || []).replace(/'/g, "&#39;").replace(/"/g, "&quot;");
        const gramajeKey = gramaje ? gramaje.toString() : 'sin-gramaje';
        const varianteKey = varianteId ? varianteId.toString() : 'sin-variante';

        // Buscamos si ya existe el MISMO producto, con la MISMA variante y MODIFICADORES (solo si NO es premio)
        const existingItem = !esPremioLealtad ? Array.from(listaTicket.querySelectorAll('.ticket-item')).find(item => {
            return parseInt(item.dataset.productoId, 10) === id
                && item.dataset.modificadores === modsString
                && item.dataset.gramaje === gramajeKey
                && item.dataset.tiempo === tiempoGlobal
                && (item.dataset.varianteId || 'sin-variante') === varianteKey;
        }) : null;

        if (existingItem) {
            const cantidadSpan = existingItem.querySelector('.cantidad-platillo');
            const cantidad = parseInt(cantidadSpan.innerText, 10) + 1;
            cantidadSpan.innerText = cantidad;
            existingItem.dataset.cantidad = cantidad;

            const precioSpan = existingItem.querySelector('.precio-platillo');
            precioSpan.innerText = '$' + (precioUnitario * cantidad).toFixed(2);
            existingItem.dataset.precio = precioUnitario;

            ticketSubtotal += precioUnitario;
            actualizarTotales();
            seleccionarItem(existingItem.id);
            return existingItem.id;
        }

        contadorItems++;
        const itemId = 'ticket-item-' + contadorItems;

        const etiquetaGramaje = gramaje ? `<span class="text-[7px] text-[var(--text-muted)] font-bold bg-[var(--input-bg)] border border-[var(--border-color)] px-1.5 py-0.5 rounded-md shadow-sm">${gramaje}g</span>` : '';

        let etiquetaTiempo = '';
        if (tiempoGlobal !== 'sin-tiempo') {
            const t = tiempoGlobal === 'primer-tiempo' ? '1T' : (tiempoGlobal === 'segundo-tiempo' ? '2T' : '3T');
            etiquetaTiempo = `<span class="text-[7px] text-[var(--text-muted)] font-bold bg-[var(--input-bg)] border border-[var(--border-color)] px-1.5 py-0.5 rounded-md shadow-sm">${t}</span>`;
        }

        const etiquetaPorPeso = sePorPeso
            ? `<span class="text-[7px] text-orange-500 font-bold bg-orange-500/10 border border-orange-500/20 px-1.5 py-0.5 rounded-md"><i class="fas fa-weight-hanging"></i> Por peso</span>`
            : '';

        const itemHTML = `
            <div id="${itemId}" 
                data-producto-id="${id}" 
                data-variante-id="${varianteId || ''}" 
                data-cantidad="1" 
                data-precio="${precioUnitario}" 
                data-modificadores="${modsString}" 
                data-gramaje="${gramajeKey}" 
                data-tiempo="${tiempoGlobal}" 
                data-se-por-peso="${sePorPeso ? '1' : '0'}" 
                data-precio100g="${precioPor100g}" 
                data-es-premio-lealtad="${esPremioLealtad ? '1' : '0'}" 
                data-sellos-canjeados="${sellosCanjeados}" 
                data-cliente-id="${clienteId || ''}" 
                class="ticket-item animate-item relative w-full rounded-[18px] bg-[var(--bg-panel)] border border-[var(--border-color)] shadow-sm p-4 flex flex-col gap-3 cursor-pointer transition-all duration-300 outline-none" 
                onclick="seleccionarItem('${itemId}')">

                <div class="flex justify-between items-start gap-2">
                    <div class="flex-1">
                        <h3 class="text-[12px] font-bold text-[var(--text-main)] leading-tight nombre-platillo">${nombre}</h3>
                        <div class="flex flex-wrap gap-1.5 mt-1.5 empty:hidden">
                            <div class="gramaje-etiqueta empty:hidden">${etiquetaGramaje}</div>
                            ${etiquetaTiempo}
                            ${etiquetaPorPeso}
                        </div>
                    </div>
                    <span class="text-[13px] font-black text-[var(--text-main)] tracking-tight precio-platillo">$${precioUnitario.toFixed(2)}</span>
                </div>

                <div class="modificadores-lista w-full text-[10px] text-orange-500 font-medium leading-relaxed empty:hidden"></div>

                <div class="flex items-center justify-between pt-3 mt-1 border-t border-[var(--border-color)]">
                    <div class="flex items-center bg-[var(--input-bg)] rounded-[10px] p-0.5 border border-[var(--border-color)] shadow-inner" onclick="event.stopPropagation();">
                        <button type="button" onclick="decrementarCantidad('${itemId}')" class="w-7 h-7 rounded-[8px] flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-panel)] hover:text-[var(--text-main)] hover:shadow-sm transition-all outline-none">
                            <i class="fas fa-minus text-[10px]"></i>
                        </button>
                        <span class="cantidad-platillo w-8 text-center text-[12px] font-bold text-[var(--text-main)]">1</span>
                        <button type="button" onclick="incrementarCantidad('${itemId}')" class="w-7 h-7 rounded-[8px] flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-panel)] hover:text-[var(--text-main)] hover:shadow-sm transition-all outline-none">
                            <i class="fas fa-plus text-[10px]"></i>
                        </button>
                    </div>

                    <button type="button" onclick="eliminarItemFila(this); event.stopPropagation();" class="hidden btn-control-eliminar w-8 h-8 rounded-[8px] text-red-500 bg-red-500/10 border border-red-500/20 hover:bg-red-500 hover:text-white transition-all flex items-center justify-center outline-none">
                        <i class="fas fa-trash-alt text-[10px]"></i>
                    </button>
                    <button type="button" onclick="darGratis('${itemId}'); event.stopPropagation();" class="hidden btn-dar-gratis w-8 h-8 rounded-[8px] text-emerald-600 bg-emerald-500/10 border border-emerald-500/20 hover:bg-emerald-500 hover:text-white transition-all flex items-center justify-center outline-none" title="Dar gratis">
                        🎁
                    </button>
                </div>
            </div>
        `;

        listaTicket.insertAdjacentHTML('beforeend', itemHTML);
        ticketSubtotal += precioUnitario;

        // Auto-gratis para regalo_por_monto: si el umbral ya estaba
        // cumplido ANTES de agregar este item y el producto coincide,
        // lo marcamos gratis de inmediato sin esperar que el mesero toque 🎁.
        if (window._promoRegalo && window._promoRegalo.productoId === id) {
            const subtotalSinEsteItem = ticketSubtotal - precioUnitario;
            if (subtotalSinEsteItem >= window._promoRegalo.umbral && precioUnitario > 0) {
                ticketSubtotal -= precioUnitario;
                const nuevoItem = document.getElementById(itemId);
                if (nuevoItem) {
                    nuevoItem.dataset.precio = '0';
                    nuevoItem.querySelector('.precio-platillo').innerText = '$0.00';
                    const btnGratis = nuevoItem.querySelector('.btn-dar-gratis');
                    if (btnGratis) { btnGratis.classList.add('hidden'); btnGratis.classList.remove('flex'); }
                }
                if (typeof mostrarExito === 'function') mostrarExito('🎉 ¡Papas agregadas GRATIS!');
            }
        }

        actualizarTotales();
        seleccionarItem(itemId);
        listaTicket.parentElement.scrollTop = listaTicket.parentElement.scrollHeight;
        return itemId;
    };

    window.seleccionarItem = function (id) {
        deseleccionarTicket();
        itemActivo = document.getElementById(id);
        if (itemActivo) {
            itemActivo.classList.add('bg-[#3b82f6]/5', 'border-[#3b82f6]/40');
            itemActivo.classList.remove('bg-[var(--bg-panel)]', 'border-[var(--border-color)]');
            itemActivo.querySelector('.btn-control-eliminar').classList.remove('hidden');
            itemActivo.querySelector('.btn-control-eliminar').classList.add('flex');

            const modsString = itemActivo.getAttribute('data-modificadores');
            const modificadoresParaPintar = JSON.parse(modsString || '[]');
            contenedorBotonesModificadores.innerHTML = '';

            const hint = document.getElementById('barraModificadores-hint');
            if (modificadoresParaPintar.length > 0) {
                modificadoresParaPintar.forEach(mod => {
                    const nombreMod = mod.nombre || mod.descripcion || mod;
                    contenedorBotonesModificadores.insertAdjacentHTML('beforeend', `<button type="button" onclick="agregarModificadorFijo('${nombreMod}')" class="px-5 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-color)] text-[var(--text-main)] text-[10px] font-bold hover:border-[#3b82f6] transition-all shadow-sm">${nombreMod}</button>`);
                });
                if (hint) hint.textContent = 'Selección activa';
            } else {
                if (hint) hint.textContent = 'Sin modificadores';
            }
        }
    };

    window.deseleccionarTicket = function () {
        document.querySelectorAll('.ticket-item').forEach(el => {
            el.classList.remove('bg-[#3b82f6]/5', 'border-[#3b82f6]/40');
            el.classList.add('bg-[var(--bg-panel)]', 'border-[var(--border-color)]');
            if (el.querySelector('.btn-control-eliminar')) {
                el.querySelector('.btn-control-eliminar').classList.add('hidden');
                el.querySelector('.btn-control-eliminar').classList.remove('flex');
            }
        });
        itemActivo = null;
        contenedorBotonesModificadores.innerHTML = '';
        const hint = document.getElementById('barraModificadores-hint');
        if (hint) hint.textContent = 'Toca un producto para modificar';
    };

    window.agregarModificadorFijo = function (texto) {
        if (itemActivo) {
            const list = itemActivo.querySelector('.modificadores-lista');
            const separador = list.children.length > 0 ? `<span class="mx-1.5 opacity-50 text-[12px] leading-none text-orange-500">•</span>` : `<i class="fas fa-pen mr-1.5 opacity-70 text-[9px] text-orange-500"></i>`;
            list.insertAdjacentHTML('beforeend', `<span class="inline-flex items-center"><span class="nota-texto-real">${separador}${texto}</span></span>`);
        }
    };

    window.guardarNota = function () {
        const nota = document.getElementById('notaTextarea').value.trim();
        if (!itemActivo) { cerrarModal('modalNota'); return; }
        if (nota.length === 0) { mostrarError('Nota vacía.'); return; }

        const list = itemActivo.querySelector('.modificadores-lista');
        const separador = list.children.length > 0 ? `<span class="mx-1.5 opacity-50 text-[12px] leading-none text-orange-500">•</span>` : `<i class="fas fa-pen mr-1.5 opacity-70 text-[9px] text-orange-500"></i>`;
        list.insertAdjacentHTML('beforeend', `<span class="inline-flex items-center"><span class="nota-texto-real">${separador}${nota}</span></span>`);

        itemActivo.dataset.nota = nota; notaGeneral = nota; cerrarModal('modalNota');
    };

    window.incrementarCantidad = function (id) {
        const item = document.getElementById(id); if (!item) return;
        const cantidadSpan = item.querySelector('.cantidad-platillo');
        const precioUnitario = parseFloat(item.dataset.precio) || 0;
        let cantidad = parseInt(cantidadSpan.innerText, 10) + 1;
        cantidadSpan.innerText = cantidad; item.dataset.cantidad = cantidad;
        item.querySelector('.precio-platillo').innerText = '$' + (precioUnitario * cantidad).toFixed(2);
        ticketSubtotal += precioUnitario; actualizarTotales();
    };

    window.decrementarCantidad = function (id) {
        const item = document.getElementById(id); if (!item) return;
        const cantidadSpan = item.querySelector('.cantidad-platillo');
        const precioUnitario = parseFloat(item.dataset.precio) || 0;
        let cantidad = parseInt(cantidadSpan.innerText, 10) - 1;
        if (cantidad <= 0) { eliminarItemFila(item.querySelector('.btn-control-eliminar')); return; }
        cantidadSpan.innerText = cantidad; item.dataset.cantidad = cantidad;
        item.querySelector('.precio-platillo').innerText = '$' + (precioUnitario * cantidad).toFixed(2);
        ticketSubtotal -= precioUnitario; actualizarTotales();
    };

    window.eliminarItemFila = function (btn) {
        const fila = btn.closest('.ticket-item');
        if (!fila) return;

        // --- REVERSO DE LEALTAD SI ES UN PREMIO ---
        const esPremio = fila.dataset.esPremioLealtad === '1';
        const sellosCanjeados = parseInt(fila.dataset.sellosCanjeados, 10) || 0;
        const clienteId = fila.dataset.clienteId;

        if (esPremio && sellosCanjeados > 0 && clienteId) {
            const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || window.csrfToken;
            
            fetch('/pos/clientes/revertir-canje', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-TOKEN': csrfToken,
                    'Accept': 'application/json'
                },
                body: JSON.stringify({
                    cliente_id: clienteId,
                    sellos_a_revertir: sellosCanjeados
                })
            })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    if (typeof mostrarExito === 'function') {
                        mostrarExito("Canje cancelado. Sellos devueltos al cliente.");
                    }
                    
                    // Actualizar visualmente la tarjeta de lealtad al estado previo
                    const lealtadSellos = document.getElementById('lealtad-sellos');
                    const lealtadMensaje = document.getElementById('lealtad-mensaje');
                    const tarjetaLealtad = document.getElementById('tarjeta-lealtad');

                    if (lealtadSellos) {
                        lealtadSellos.innerHTML = `${data.nuevos_sellos} <i class="fas fa-star text-[8px] ml-0.5"></i>`;
                    }
                    
                    // Si al devolver sellos vuelve a tener premio disponible
                    if (tarjetaLealtad && window.__ultimaLealtad) {
                        const premio = window.__ultimaLealtad.premio;
                        const metaNombre = window.__ultimaLealtad.metaNombre;
                        const metaReq = window.__ultimaLealtad.metaReq;
                        
                        if (premio && premio !== 'null') {
                            tarjetaLealtad.className = "col-span-2 mt-2 flex flex-col p-3 rounded-[16px] bg-gradient-to-br from-emerald-50 to-white border border-emerald-200 shadow-sm relative overflow-hidden";
                            if (lealtadMensaje) {
                                lealtadMensaje.innerHTML = `
                                    <span class="text-emerald-700 font-bold">¡Premio Disponible!</span><br>
                                    <span class="text-slate-800">${premio}</span>
                                    <button type="button" onclick="window.canjearPremioLealtad('${premio}', ${clienteId})" class="mt-2 w-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black py-1.5 px-3 rounded-xl shadow-sm transition-all active:scale-95">
                                        <i class="fas fa-gift mr-1"></i> Canjear Premio
                                    </button>
                                `;
                            }
                        }
                    }
                }
            })
            .catch(err => console.error("Error al revertir canje:", err));
        }

        ticketSubtotal -= (parseInt(fila.dataset.cantidad, 10) * parseFloat(fila.dataset.precio));
        fila.remove(); 
        actualizarTotales(); 
        deseleccionarTicket();
        
        if (document.getElementById('listaTicket').children.length === 0) {
            document.getElementById('estadoVacio').classList.remove('hidden');
        }
    };
    
    if (typeof window.propinaGlobal === 'undefined') {
        window.propinaGlobal = 0;
    }

    window.darGratis = function (itemId) {
        const item = document.getElementById(itemId);
        if (!item) return;
        const precio = parseFloat(item.dataset.precio) || 0;
        const cantidad = parseInt(item.dataset.cantidad, 10) || 1;
        ticketSubtotal -= precio * cantidad;
        item.dataset.precio = '0';
        item.querySelector('.precio-platillo').innerText = '$0.00';
        item.querySelector('.btn-dar-gratis').classList.add('hidden');
        item.querySelector('.btn-dar-gratis').classList.remove('flex');
        actualizarTotales();
        if (typeof mostrarExito === 'function') mostrarExito('¡Producto marcado como GRATIS! 🎁');
    };

    window.actualizarTotales = function () {
        const descuento2x1Monto = calcularDescuento2x1Monto();
        const descuentoComboMonto = calcularDescuentoComboMonto();
        const subtotalTras2x1 = Math.max(0, ticketSubtotal - descuento2x1Monto - descuentoComboMonto);
        const descuentoPctMonto = subtotalTras2x1 * (descuentoPorcentaje / 100);
        const subtotalConDescuento = Math.max(0, subtotalTras2x1 - descuentoPctMonto);
        const totalDescuento = descuento2x1Monto + descuentoComboMonto + descuentoPctMonto;

        // Fila de descuento: muestra el monto total descontado si hay alguno
        const filaDesc = document.getElementById('filaDescuento');
        const txtDesc  = document.getElementById('txtDescuento');
        const lblDesc  = document.getElementById('lblDescuentoNombre');
        if (filaDesc && txtDesc) {
            if (totalDescuento > 0) {
                filaDesc.classList.remove('hidden');
                filaDesc.classList.add('flex');
                txtDesc.innerText = '-$' + totalDescuento.toFixed(2);
                if (lblDesc) {
                    if (comboActivo && comboNombre) lblDesc.textContent = comboNombre;
                    else if (promocion2x1Activa && promocion2x1Nombre) lblDesc.textContent = promocion2x1Nombre;
                    else lblDesc.textContent = 'Descuento';
                }
            } else {
                filaDesc.classList.add('hidden');
                filaDesc.classList.remove('flex');
            }
        }

        /* IVA_BLOCK_START — iva_comanda_ticket_js
        // --- AJUSTE: IVA habilitable desde configuración global ---
        const ivaConfig = (window.ComandaConfig && window.ComandaConfig.iva) || { habilitado: true, porcentaje: 16 };
        const iva = ivaConfig.habilitado ? subtotalConDescuento * (ivaConfig.porcentaje / 100) : 0;
        window.totalComandaSinPropina = subtotalConDescuento + iva;
        document.getElementById('txtSubtotal').innerText = '$' + subtotalConDescuento.toFixed(2);
        document.getElementById('txtIva').innerText = '$' + iva.toFixed(2);
        IVA_BLOCK_END */
        const iva = 0; // IVA desactivado
        window.totalComandaSinPropina = subtotalConDescuento;
        document.getElementById('txtSubtotal').innerText = '$' + ticketSubtotal.toFixed(2);
        const txtIvaEl = document.getElementById('txtIva'); if (txtIvaEl) txtIvaEl.innerText = '$0.00';

        // Si tienes un elemento visual para renderizar el monto de la propina, lo actualizamos aquí:
        const txtPropina = document.getElementById('txtPropina');
        if (txtPropina) {
            txtPropina.innerText = '$' + window.propinaGlobal.toFixed(2);
        }

        // --- NUEVO: comisión de plataforma de delivery (Rappi/Uber/DiDi) ---
        // Misma fórmula que CajaService en el servidor, para que lo que ve el
        // mesero coincida con lo que cobra Caja y con el ticket impreso:
        //   base       = subtotal + IVA del producto
        //   comisión   = base * %plataforma
        //   IVA com.   = comisión * %iva
        // y el total de comisión SE SUMA al total del pedido.
        /* IVA_BLOCK_START — total_comision_con_iva
        const totalComision = window.calcularComisionDelivery(subtotalConDescuento + iva);
        const totalFinal = subtotalConDescuento + iva + window.propinaGlobal + totalComision;
        IVA_BLOCK_END */
        const totalComision = window.calcularComisionDelivery(subtotalConDescuento); // IVA desactivado
        const totalFinal = subtotalConDescuento + window.propinaGlobal + totalComision;
        const txtTotalComanda = document.getElementById('txtTotalComanda');
        if (txtTotalComanda) {
            txtTotalComanda.innerText = '$' + totalFinal.toFixed(2);
        }

        // ── Sincronizar barra fija inferior (solo móvil) ──────────────────
        const barraTotal = document.getElementById('barra-mobile-total');
        const barraCount = document.getElementById('barra-mobile-count');
        if (barraTotal) barraTotal.innerText = '$' + totalFinal.toFixed(2);
        if (barraCount) {
            const totalItems = document.querySelectorAll('#listaTicket .ticket-item').length;
            barraCount.innerText = totalItems;
        }

        actualizarVistaTotal();

        // ── Promo: regalo_por_monto (Miércoles $249+) ─────────────────
        let bannerRegalo = document.getElementById('banner-promo-regalo');
        if (window._promoRegalo) {
            if (!bannerRegalo) {
                bannerRegalo = document.createElement('div');
                bannerRegalo.id = 'banner-promo-regalo';
                bannerRegalo.className = 'w-full rounded-[14px] border px-4 py-3 text-sm font-bold flex items-center justify-between gap-3 mt-1';
                const lista = document.getElementById('listaTicket');
                if (lista && lista.parentElement) lista.parentElement.insertBefore(bannerRegalo, lista);
            }
            const umbral = window._promoRegalo.umbral;
            if (ticketSubtotal >= umbral) {
                bannerRegalo.className = bannerRegalo.className.replace(/border-\S+/g, '').trim();
                bannerRegalo.className += ' border-emerald-300 bg-emerald-50 text-emerald-700';
                bannerRegalo.innerHTML = `<span>🎉 ¡Papas gratis desbloqueadas! Agrega las papas al ticket.</span>`;
            } else {
                const falta = (umbral - ticketSubtotal).toFixed(2);
                bannerRegalo.className = bannerRegalo.className.replace(/border-\S+/g, '').trim();
                bannerRegalo.className += ' border-blue-200 bg-blue-50 text-blue-600';
                bannerRegalo.innerHTML = `<span>🎁 Falta <b>$${falta}</b> para papas gratis</span>`;
            }
        } else if (bannerRegalo) {
            bannerRegalo.remove();
        }

        // ── Promo: regalo_manual (Jueves) y regalo_por_monto (Miércoles) ──
        const umbralAlcanzado = window._promoRegalo && ticketSubtotal >= window._promoRegalo.umbral;
        document.querySelectorAll('#listaTicket .ticket-item').forEach(item => {
            const btn = item.querySelector('.btn-dar-gratis');
            if (!btn) return;
            const pid = parseInt(item.dataset.productoId, 10);
            const estaGratis = parseFloat(item.dataset.precio) === 0;
            const esRegaloManual   = !estaGratis && window._promoRegaloManual && window._promoRegaloManual.productIds.includes(pid);
            const esRegaloPorMonto = !estaGratis && umbralAlcanzado && window._promoRegalo.productoId === pid;
            if (esRegaloManual || esRegaloPorMonto) {
                btn.classList.remove('hidden');
                btn.classList.add('flex');
            } else {
                btn.classList.add('hidden');
                btn.classList.remove('flex');
            }
        });
    };

    /**
     * Calcula la comisión de la plataforma de delivery sobre una base dada,
     * pinta el desglose en pantalla y devuelve el total de comisión.
     * Si la mesa NO es de delivery, oculta el bloque y devuelve 0.
     */
    window.calcularComisionDelivery = function (base) {
        const bloque = document.getElementById('bloqueComisionDelivery');
        const cfg = (window.ComandaConfig && window.ComandaConfig.delivery) || null;

        if (!cfg || !cfg.esDelivery) {
            if (bloque) bloque.classList.add('hidden');
            return 0;
        }

        const pctComision = parseFloat(cfg.comisionPorcentaje) || 0;
        const pctIva      = parseFloat(cfg.comisionIvaPorcentaje) || 0;

        const comision    = base * (pctComision / 100);
        const comisionIva = comision * (pctIva / 100);

        if (bloque) {
            bloque.classList.remove('hidden');

            const setTxt = (id, valor) => {
                const el = document.getElementById(id);
                if (el) el.innerText = valor;
            };

            setTxt('txtPlataformaNombre', cfg.plataforma || 'Delivery');
            setTxt('txtComisionPorcentaje', pctComision.toFixed(0));
            setTxt('txtComisionIvaPorcentaje', pctIva.toFixed(0));
            setTxt('txtComision', '$' + comision.toFixed(2));
            setTxt('txtComisionIva', '$' + comisionIva.toFixed(2));
        }

        return comision + comisionIva;
    };

    window.limpiarTicket = function () {
        document.getElementById('listaTicket').innerHTML = ''; document.getElementById('estadoVacio').classList.remove('hidden');
        ticketSubtotal = 0; descuentoPorcentaje = 0; notaGeneral = '';
        promocion2x1Activa = false; promocion2x1Nombre = '';
        comboActivo = false; comboNombre = ''; comboProductoIds = []; comboMonto = 0;
        window._promoRegalo = null;
        window._promoRegaloManual = null;
        const bannerRegalo = document.getElementById('banner-promo-regalo');
        if (bannerRegalo) bannerRegalo.remove();
        window.propinaGlobal = 0; // <--- Reseteamos la propina al limpiar el ticket
        
        const txtPropina = document.getElementById('txtPropina');
        if (txtPropina) txtPropina.innerText = '$0.00';

        actualizarTotales(); deseleccionarTicket();
    };

    // ---------------------------------------------------------------
    // Tiempos de cocina (S / 1 / 2 / 3) que se etiquetan en cada línea
    // del ticket al agregarla.
    // ---------------------------------------------------------------
    window.cambiarTiempoGlobal = function (tiempo) {
        tiempoGlobal = tiempo;
        const mapas = ['sin-tiempo', 'primer-tiempo', 'segundo-tiempo', 'tercer-tiempo'];
        const ids = ['tiempo-global-sin', 'tiempo-global-1', 'tiempo-global-2', 'tiempo-global-3'];
        ids.forEach((id, i) => {
            const btn = document.getElementById(id);
            if (mapas[i] === tiempo) btn.className = "w-8 h-6 rounded flex items-center justify-center text-[10px] font-bold bg-[var(--text-main)] text-[var(--bg-base)] transition-all";
            else btn.className = "w-8 h-6 rounded flex items-center justify-center text-[10px] font-bold text-[var(--text-muted)] hover:text-[var(--text-main)] transition-all";
        });
    };
})();
