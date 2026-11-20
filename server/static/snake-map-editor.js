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
    let mini, selected = null, draft, tool, cells, activeCell, pointer = null;

    const dimensionsValid = (height, width) =>
        [height, width].every(size => Number.isInteger(size) && size >= 2 && size <= 24);
    const mirror = (index, height, width) => height * width - 1 - index;
    const isSpawn = (index, height, width) => index === 0 || index === height * width - 1;

    function validatePath({height, width, blocked}) {
        const end = height * width - 1;
        const queue = [0], visited = new Set(queue);
        for (let i = 0; i < queue.length; i++) {
            const index = queue[i], column = index % width;
            if (index === end) return true;
            const neighbors = [index - width, index + width];
            if (column > 0) neighbors.push(index - 1);
            if (column < width - 1) neighbors.push(index + 1);
            for (const next of neighbors) {
                if (next < 0 || next > end || blocked.has(next) || visited.has(next)) continue;
                visited.add(next);
                queue.push(next);
            }
        }
        return false;
    }

    function validateDraft() {
        const error = !widthInput.validity.valid || !heightInput.validity.valid
            ? 'Map dimensions must be integers from 2 to 24.'
            : !validatePath(draft) ? 'The spawn points must be connected.' : '';
        control('error').textContent = error ? I18n.t(error) : '';
        control('apply').disabled = Boolean(error);
        control('export').disabled = Boolean(error);
        return !error;
    }

    function render() {
        const {height, width, blocked} = draft;
        grid.style.setProperty('--map-width', width);
        activeCell = 0;
        cells = Array.from({length: height * width}, (_, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'snake-map-cell';
            button.dataset.index = index;
            button.tabIndex = index === 0 ? 0 : -1;
            if (isSpawn(index, height, width)) {
                const seat = index === 0 ? 1 : 2;
                button.dataset.spawn = seat;
                button.textContent = 'P' + seat;
                button.setAttribute('aria-label', I18n.t('Player {0} spawn', seat));
                button.setAttribute('aria-disabled', 'true');
            } else {
                button.setAttribute('aria-label', I18n.t('Row {0}, column {1}', Math.floor(index / width) + 1, index % width + 1));
                button.setAttribute('aria-pressed', String(blocked.has(index)));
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
        const {height, width, blocked} = draft;
        if (isSpawn(index, height, width)) return;
        for (const cell of [index, mirror(index, height, width)]) {
            const drawing = tool === 'draw';
            if (drawing) blocked.add(cell);
            else blocked.delete(cell);
            cells[cell].setAttribute('aria-pressed', String(drawing));
        }
        validateDraft();
    }

    function syncSize() {
        const height = heightInput.valueAsNumber, width = widthInput.valueAsNumber;
        if (!dimensionsValid(height, width) || (height === draft.height && width === draft.width)) {
            validateDraft();
            return;
        }
        const kept = new Set();
        for (const index of draft.blocked) {
            const row = Math.floor(index / draft.width), column = index % draft.width;
            if (row < height && column < width && !isSpawn(row * width + column, height, width)) {
                kept.add(row * width + column);
            }
        }
        draft = {height, width, blocked: new Set([...kept].filter(index => kept.has(mirror(index, height, width))))};
        render();
    }

    function setDraft(value) {
        draft = value;
        widthInput.value = draft.width;
        heightInput.value = draft.height;
        render();
    }

    function mapData() {
        const {height, width, blocked} = draft;
        return {height, width, obstacle: [...blocked].sort((a, b) => a - b)
            .map(index => ({x: Math.floor(index / width) + 1, y: index % width + 1}))};
    }

    function readMap() {
        let value;
        try { value = JSON.parse(json.value); }
        catch { throw new Error('Invalid map JSON.'); }
        const {height, width, obstacle} = value ?? {};
        if (!dimensionsValid(height, width)) throw new Error('Map dimensions must be integers from 2 to 24.');
        if (mini && (height !== 10 || width !== 11)) throw new Error('Mini Snake requires 10 rows and 11 columns.');
        if (!Array.isArray(obstacle)) throw new Error('Invalid obstacle list.');
        const blocked = new Set();
        for (const point of obstacle) {
            const {x, y} = point ?? {};
            if (!Number.isInteger(x) || !Number.isInteger(y) || x < 1 || x > height || y < 1 || y > width) {
                throw new Error('Obstacle outside the board.');
            }
            const index = (x - 1) * width + y - 1;
            if (isSpawn(index, height, width)) throw new Error('An obstacle cannot cover a spawn point.');
            if (blocked.has(index)) throw new Error('Obstacle coordinates must be unique.');
            blocked.add(index);
        }
        if ([...blocked].some(index => !blocked.has(mirror(index, height, width)))) {
            throw new Error('Obstacles must be symmetric about the center.');
        }
        const map = {height, width, blocked};
        if (!validatePath(map)) throw new Error('The spawn points must be connected.');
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
        widthInput.disabled = heightInput.disabled = mini;
        const {height, width, obstacle} = selected ?? {height: 10, width: mini ? 11 : 13, obstacle: []};
        setDraft({height, width, blocked: new Set(obstacle.map(({x, y}) => (x - 1) * width + y - 1))});
        json.value = '';
        jsonStatus.textContent = '';
        json.closest('details').open = false;
        setTool('draw');
        dialog.showModal();
    });
    random.addEventListener('click', () => { selectMap(null); edit.focus(); });
    control('cancel').addEventListener('click', () => dialog.close());
    control('apply').addEventListener('click', () => {
        if (!validateDraft()) return;
        selectMap(mapData());
        dialog.close();
    });
    dialog.addEventListener('close', () => edit.focus());
    for (const input of [widthInput, heightInput]) {
        input.addEventListener('input', validateDraft);
        input.addEventListener('change', syncSize);
    }
    for (const button of tools) button.addEventListener('click', () => setTool(button.dataset.mapTool));
    control('clear').addEventListener('click', () => { draft.blocked.clear(); render(); });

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
        json.value = JSON.stringify(mapData(), null, 2);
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
            setting.hidden = game !== 'snake' && !mini;
            selectMap(null, false);
        },
        get map() { return selected; },
        get open() { return dialog.open; },
    };
};
