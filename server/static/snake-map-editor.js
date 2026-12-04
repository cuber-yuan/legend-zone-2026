window.initSnakeMapEditor = function (onChange) {
    const setting = document.getElementById('snake-map-setting');
    const dialog = document.getElementById('snake-map-editor');
    const control = name => dialog.querySelector(`[data-map-${name}]`);
    const edit = setting.querySelector('[data-map-edit]');
    const random = setting.querySelector('[data-map-random]');
    const grid = control('grid');
    const widthInput = control('width');
    const heightInput = control('height');
    const json = control('json');
    const jsonStatus = control('json-status');
    const tools = [...dialog.querySelectorAll('[data-map-tool]')];
    const tankTerrain = ['brick', 'water', 'steel'];
    const tankSpawns = new Map([[2, 1], [6, 1], [74, 2], [78, 2]]);
    const tankBases = new Map([[4, 1], [76, 2]]);
    const tankProtected = new Map([...tankSpawns, ...tankBases]);
    let mini, tank, selected = null, draft, tool, cells, activeCell, pointer = null;

    const dimensionsValid = (height, width) =>
        [height, width].every(size => Number.isInteger(size) && size >= 2 && size <= 24);
    const mirror = (index, height, width) => height * width - 1 - index;
    const protectedSeat = (index, height, width) => {
        if (tank) return tankProtected.get(index);
        if (index === 0) return 1;
        if (index === height * width - 1) return 2;
    };

    function pathError({height, width, terrain}) {
        const end = height * width - 1, start = tank ? 2 : 0;
        function adjacent(index) {
            const column = index % width;
            const neighbors = [index - width, index + width];
            if (column > 0) neighbors.push(index - 1);
            if (column < width - 1) neighbors.push(index + 1);
            return neighbors.filter(next => next >= 0 && next <= end);
        }
        const queue = [start], visited = new Set(queue);
        for (let i = 0; i < queue.length; i++) {
            for (const next of adjacent(queue[i])) {
                if (visited.has(next) || (tank && tankBases.has(next))) continue;
                const kind = terrain.get(next);
                if (kind && kind !== 'brick') continue;
                visited.add(next);
                queue.push(next);
            }
        }
        if (tank) {
            const tanksConnected = [...tankSpawns.keys()].every(index => visited.has(index));
            const basesReachable = [...tankBases.keys()].every(index => adjacent(index).some(next => visited.has(next)));
            return tanksConnected && basesReachable
                ? '' : 'All tanks and bases need a connected route through open cells or bricks.';
        }
        return visited.has(end) ? '' : 'The spawn points must be connected.';
    }

    function updateCell(button, kind) {
        button.dataset.terrain = kind ?? '';
        button.setAttribute('aria-pressed', String(Boolean(kind)));
        const {index} = button.dataset;
        const position = I18n.t('Row {0}, column {1}', Math.floor(index / draft.width) + 1, index % draft.width + 1);
        const label = {brick: 'Brick', water: 'Water', steel: 'Steel'}[kind];
        button.setAttribute('aria-label', label ? position + ' · ' + I18n.t(label) : position);
    }

    function validateDraft() {
        const error = !widthInput.validity.valid || !heightInput.validity.valid
            ? 'Map dimensions must be integers from 2 to 24.'
            : pathError(draft);
        control('error').textContent = error ? I18n.t(error) : '';
        control('apply').disabled = Boolean(error);
        control('export').disabled = Boolean(error);
        return !error;
    }

    function render() {
        const {height, width, terrain} = draft;
        grid.style.setProperty('--map-width', width);
        activeCell = 0;
        cells = Array.from({length: height * width}, (_, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'snake-map-cell';
            button.dataset.index = index;
            button.tabIndex = index === 0 ? 0 : -1;
            const seat = protectedSeat(index, height, width);
            if (seat) {
                const base = tank && tankBases.has(index);
                button.dataset.spawn = seat;
                button.textContent = (base ? 'B' : tank ? 'T' : 'P') + seat;
                button.setAttribute('aria-label', I18n.t(base ? 'Player {0} base' : tank ? 'Player {0} tank' : 'Player {0} spawn', seat));
                button.setAttribute('aria-disabled', 'true');
            } else {
                updateCell(button, terrain.get(index));
            }
            return button;
        });
        grid.replaceChildren(...cells);
        validateDraft();
    }

    function setTool(next) {
        tool = next;
        for (const button of tools) button.setAttribute('aria-pressed', String(button.dataset.mapTool === tool));
    }

    function paint(index) {
        const {height, width, terrain} = draft;
        if (protectedSeat(index, height, width)) return;
        for (const cell of [index, mirror(index, height, width)]) {
            if (tool === 'erase') terrain.delete(cell);
            else terrain.set(cell, tool);
            updateCell(cells[cell], terrain.get(cell));
        }
        validateDraft();
    }

    function syncSize() {
        const height = heightInput.valueAsNumber, width = widthInput.valueAsNumber;
        if (!dimensionsValid(height, width) || (height === draft.height && width === draft.width)) {
            validateDraft();
            return;
        }
        const kept = new Map();
        for (const [index, kind] of draft.terrain) {
            const row = Math.floor(index / draft.width), column = index % draft.width;
            if (row < height && column < width && !protectedSeat(row * width + column, height, width)) {
                kept.set(row * width + column, kind);
            }
        }
        draft = {height, width, terrain: new Map([...kept].filter(([index]) => kept.has(mirror(index, height, width))))};
        render();
    }

    function setDraft(value) {
        draft = value;
        widthInput.value = draft.width;
        heightInput.value = draft.height;
        render();
    }

    function mapData({height, width, terrain}) {
        if (tank) {
            const masks = Object.fromEntries(tankTerrain.map(kind => [kind + 'field', [0, 0, 0]]));
            for (const [index, kind] of terrain) {
                masks[kind + 'field'][Math.floor(index / 27)] |= 1 << (index % 27);
            }
            return masks;
        }
        return {height, width, obstacle: [...terrain.keys()].sort((a, b) => a - b)
            .map(index => ({x: Math.floor(index / width) + 1, y: index % width + 1}))};
    }

    function readTankMap(value) {
        const terrain = new Map();
        for (const kind of tankTerrain) {
            const masks = value?.[kind + 'field'] ?? value?.[kind];
            if (!Array.isArray(masks) || masks.length !== 3 ||
                !masks.every(mask => Number.isInteger(mask) && mask >= 0 && mask < (1 << 27))) {
                throw new Error('Terrain must contain three unsigned 27-bit integers.');
            }
            for (let index = 0; index < 81; index++) {
                if (!(masks[Math.floor(index / 27)] & (1 << (index % 27)))) continue;
                if (terrain.has(index)) throw new Error('Terrain types cannot overlap.');
                if (tankProtected.has(index)) throw new Error('Terrain cannot cover a tank or base.');
                terrain.set(index, kind);
            }
        }
        return {height: 9, width: 9, terrain};
    }

    function readSnakeMap(value) {
        const {height, width, obstacle} = value ?? {};
        if (!dimensionsValid(height, width)) throw new Error('Map dimensions must be integers from 2 to 24.');
        if (mini && (height !== 10 || width !== 11)) throw new Error('Mini Snake requires 10 rows and 11 columns.');
        if (!Array.isArray(obstacle)) throw new Error('Invalid obstacle list.');
        const terrain = new Map();
        for (const point of obstacle) {
            const {x, y} = point ?? {};
            if (!Number.isInteger(x) || !Number.isInteger(y) || x < 1 || x > height || y < 1 || y > width) {
                throw new Error('Obstacle outside the board.');
            }
            const index = (x - 1) * width + y - 1;
            if (protectedSeat(index, height, width)) throw new Error('An obstacle cannot cover a spawn point.');
            if (terrain.has(index)) throw new Error('Obstacle coordinates must be unique.');
            terrain.set(index, 'draw');
        }
        return {height, width, terrain};
    }

    function readMap() {
        let value;
        try { value = JSON.parse(json.value); }
        catch { throw new Error('Invalid map JSON.'); }
        const map = tank ? readTankMap(value) : readSnakeMap(value);
        const {height, width, terrain} = map;
        if ([...terrain].some(([index, kind]) => terrain.get(mirror(index, height, width)) !== kind)) {
            throw new Error('Obstacles must be symmetric about the center.');
        }
        const error = pathError(map);
        if (error) throw new Error(error);
        return map;
    }

    function selectMap(map, notify = true) {
        selected = map;
        setting.querySelector('[data-map-summary]').textContent = map
            ? I18n.t('Custom map') + ` · ${map.width} × ${map.height}` : I18n.t('Random map');
        random.hidden = !map;
        if (notify) onChange();
    }

    edit.addEventListener('click', () => {
        widthInput.disabled = heightInput.disabled = mini || tank;
        for (const label of dialog.querySelectorAll('[data-map-dimension]')) label.hidden = mini || tank;
        for (const button of tools) {
            const kind = button.dataset.mapTool;
            button.hidden = kind !== 'erase' && (tank ? kind === 'draw' : kind !== 'draw');
        }
        control('snake-editor-help').hidden = control('snake-json-help').hidden = tank;
        control('tank-editor-help').hidden = control('tank-json-help').hidden = !tank;
        control('clear').textContent = I18n.t(tank ? 'Clear terrain' : 'Clear obstacles');
        setDraft(selected
            ? {...selected, terrain: new Map(selected.terrain)}
            : {height: tank ? 9 : 10, width: tank ? 9 : mini ? 11 : 13, terrain: new Map()});
        json.value = '';
        jsonStatus.textContent = '';
        json.closest('details').open = false;
        setTool(tank ? 'brick' : 'draw');
        dialog.showModal();
    });
    random.addEventListener('click', () => { selectMap(null); edit.focus(); });
    control('cancel').addEventListener('click', () => dialog.close());
    control('apply').addEventListener('click', () => {
        if (!validateDraft()) return;
        selectMap(draft);
        dialog.close();
    });
    dialog.addEventListener('close', () => edit.focus());
    for (const input of [widthInput, heightInput]) {
        input.addEventListener('input', validateDraft);
        input.addEventListener('change', syncSize);
    }
    for (const button of tools) button.addEventListener('click', () => setTool(button.dataset.mapTool));
    control('clear').addEventListener('click', () => { draft.terrain.clear(); render(); });

    grid.addEventListener('click', event => {
        if (event.target.matches('.snake-map-cell')) paint(Number(event.target.dataset.index));
    });
    grid.addEventListener('pointerdown', event => {
        if (pointer !== null || event.button !== 0 || !event.target.matches('.snake-map-cell')) return;
        pointer = event.pointerId;
        grid.setPointerCapture(pointer);
        paint(Number(event.target.dataset.index));
    });
    grid.addEventListener('pointermove', event => {
        if (pointer !== event.pointerId) return;
        const cell = document.elementFromPoint(event.clientX, event.clientY);
        if (cell?.parentElement === grid) paint(Number(cell.dataset.index));
    });
    grid.addEventListener('lostpointercapture', event => {
        if (event.pointerId === pointer) pointer = null;
    });
    grid.addEventListener('focusin', event => {
        if (!event.target.matches('.snake-map-cell')) return;
        cells[activeCell].tabIndex = -1;
        activeCell = Number(event.target.dataset.index);
        cells[activeCell].tabIndex = 0;
    });
    grid.addEventListener('keydown', event => {
        if (!event.target.matches('.snake-map-cell')) return;
        const {width} = draft, index = activeCell;
        let next;
        switch (event.key) {
            case 'ArrowUp': next = index - width; break;
            case 'ArrowDown': next = index + width; break;
            case 'ArrowLeft': next = index % width ? index - 1 : index; break;
            case 'ArrowRight': next = index % width < width - 1 ? index + 1 : index; break;
            default: return;
        }
        event.preventDefault();
        cells[next]?.focus();
    });
    control('import').addEventListener('click', () => {
        try {
            setDraft(readMap());
            jsonStatus.textContent = I18n.t('Map imported.');
        } catch (error) {
            jsonStatus.textContent = I18n.t(error.message);
        }
    });
    control('export').addEventListener('click', async () => {
        if (!validateDraft()) return;
        json.value = JSON.stringify(mapData(draft), null, 2);
        try {
            await navigator.clipboard.writeText(json.value);
            jsonStatus.textContent = I18n.t('Copied!');
        } catch {
            json.focus();
            json.select();
            jsonStatus.textContent = I18n.t('Copy the selected JSON.');
        }
    });

    return {
        reset(game) {
            mini = game === 'msnake';
            tank = game === 'tank';
            setting.hidden = game !== 'snake' && !mini && !tank;
            selectMap(null, false);
        },
        get map() { return selected && mapData(selected); },
        get open() { return dialog.open; },
    };
};
