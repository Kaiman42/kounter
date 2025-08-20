const { marked } = require('marked');

// --- Marked Configuration (only for potential future export, not live preview) ---
marked.setOptions({
    sanitize: false, smartypants: false, headerIds: false, mangle: false
});

document.addEventListener('DOMContentLoaded', () => {
    const editor = document.getElementById('editor');
    const statsContainer = document.getElementById('stats-container');
    const xrayToggle = document.getElementById('xray-toggle');
    const miniToggle = document.getElementById('mini-toggle');
    const previewToggle = document.getElementById('preview-toggle');
    const minimapContainer = document.getElementById('minimap-container');
    const minimap = document.getElementById('minimap');
    const markdownToolbar = document.getElementById('markdown-toolbar');
    const clearButton = document.getElementById('clear-button');
 
    let isXrayMode = false;
    let isMiniMode = false;
    let isPreviewMode = false;
    let rawMarkdown = '';
    let isUpdating = false;
    let lastKnownSelection = null;

    // --- History (Undo/Redo) ---
    let history = [''];
    let historyIndex = 0;
    const HISTORY_LIMIT = 100; // Limit history size

    // --- Character Analysis Engine ---
    const CHAR_TYPE = {
        LETTERS: 'Letras', SPACES: 'Espaços', NUMBERS: 'Números',
        PUNCTUATION: 'Pontuações', SYMBOLS: 'Símbolos', EMOJI: 'Emojis', UNKNOWN: 'Desconhecidos'
    };
    const REGEX_MAP = {
        [CHAR_TYPE.LETTERS]: /[a-zA-ZÀ-ú]/, [CHAR_TYPE.SPACES]: /\s/, [CHAR_TYPE.NUMBERS]: /[0-9]/,
        [CHAR_TYPE.PUNCTUATION]: /[.,;:!?()\[\]{}'"]/, [CHAR_TYPE.SYMBOLS]: /[\#$%&*+/<=>@^|~]/,
        [CHAR_TYPE.EMOJI]: /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u
    };

    function getCharType(char) {
        for (const type in REGEX_MAP) {
            if (REGEX_MAP[type].test(char)) return type;
        }
        return CHAR_TYPE.UNKNOWN;
    }

    // --- Event Listeners ---
    editor.addEventListener('input', () => {
        if (isUpdating) return;
        rawMarkdown = editor.innerText;
        updateHistory(rawMarkdown);
        updateAll();
    });
    editor.addEventListener('keydown', handleKeyDown);
    xrayToggle.addEventListener('change', () => { isXrayMode = xrayToggle.checked; updateAll(); });
    miniToggle.addEventListener('change', () => { isMiniMode = miniToggle.checked; minimapContainer.style.display = isMiniMode ? 'block' : 'none'; updateAll(); });
    previewToggle.addEventListener('change', () => {
        isPreviewMode = previewToggle.checked;
        editor.contentEditable = true; // Always editable
        editor.classList.toggle('preview-mode', isPreviewMode);
        updateAll();
    });

    document.addEventListener('selectionchange', handleSelectionChange);
    markdownToolbar.addEventListener('mousedown', handleToolbarClick);
    clearButton.addEventListener('click', clearEditor);
 
    // --- Core Update Function ---
    function updateAll() {
        if (isUpdating) return;
        isUpdating = true;

        const rawText = rawMarkdown.trim();
        const selection = (document.activeElement === editor) ? saveSelection(editor) : lastKnownSelection;

        // Render content first
        if (isPreviewMode) {
            renderPreview(rawText, isXrayMode);
        } else if (isXrayMode) {
            renderXray(rawText);
        } else {
            editor.innerText = rawText;
        }

        // Now calculate stats based on what's visible
        const textForStats = isPreviewMode ? editor.innerText : rawText;
        const stats = calculateStats(textForStats);
        updateStatsUI(stats);

        restoreSelection(editor, selection);

        if (isMiniMode) {
            renderMinimap(rawText);
        }
        
        isUpdating = false;
    }

    // --- History Logic ---
    function updateHistory(newText) {
        if (newText === history[historyIndex]) return;
        history = history.slice(0, historyIndex + 1);
        history.push(newText);
        if (history.length > HISTORY_LIMIT) {
            history.shift(); // Remove oldest entry
        }
        historyIndex = history.length - 1;
    }

    function handleKeyDown(event) {
        if (event.ctrlKey && event.key === 'z') {
            event.preventDefault();
            if (event.shiftKey) { // Redo
                if (historyIndex < history.length - 1) {
                    historyIndex++;
                    rawMarkdown = history[historyIndex];
                    updateAll();
                }
            } else { // Undo
                if (historyIndex > 0) {
                    historyIndex--;
                    rawMarkdown = history[historyIndex];
                    updateAll();
                }
            }
        }
    }

    // --- Statistics Logic (omitted for brevity) ---
    function calculateStats(text) {
        const stats = { 'Caracteres': text.length, [CHAR_TYPE.LETTERS]: 0, [CHAR_TYPE.SPACES]: 0, [CHAR_TYPE.NUMBERS]: 0, [CHAR_TYPE.PUNCTUATION]: 0, [CHAR_TYPE.SYMBOLS]: 0, [CHAR_TYPE.EMOJI]: 0, [CHAR_TYPE.UNKNOWN]: 0 };
        for (const char of [...text]) {
            stats[getCharType(char)]++;
        }
        return stats;
    }
    function updateStatsUI(stats) {
        const existingStats = new Set(Array.from(statsContainer.children).map(el => el.dataset.type));
        const newStats = new Set(Object.keys(stats).filter(key => stats[key] > 0));
        existingStats.forEach(type => {
            if (!newStats.has(type)) {
                const el = statsContainer.querySelector(`[data-type="${type}"]`);
                if (el) el.remove();
            }
        });
        for (const [label, count] of Object.entries(stats)) {
            if (count > 0) {
                let item = statsContainer.querySelector(`[data-type="${label}"]`);
                if (item) {
                    item.querySelector('.stat-value').textContent = count;
                } else {
                    item = createStatElement(label, count);
                    item.classList.add('new-item');
                    statsContainer.appendChild(item);
                }
            }
        }
    }
    function createStatElement(label, value) {
        const item = document.createElement('div');
        item.className = 'stat-item';
        item.dataset.type = label;
        const labelEl = document.createElement('span');
        labelEl.className = 'stat-label';
        labelEl.textContent = label;
        const valueEl = document.createElement('span');
        valueEl.className = 'stat-value';
        valueEl.textContent = value;
        item.appendChild(labelEl);
        item.appendChild(valueEl);
        item.addEventListener('click', () => handleStatClick(label, rawMarkdown));
        return item;
    }
    function handleStatClick(label, text) {
        if (!navigator.clipboard) return;
        let contentToCopy = '';
        if (label === 'Caracteres') {
            contentToCopy = text;
        } else {
            const regex = REGEX_MAP[label];
            if (regex) {
                contentToCopy = (text.match(new RegExp(regex.source, 'gu')) || []).join('');
            } else {
                 contentToCopy = [...text].filter(char => getCharType(char) === label).join('');
            }
        }
        if (contentToCopy) {
            navigator.clipboard.writeText(contentToCopy);
        }
    }

    // --- Rendering Logic ---
    function renderXray(text) {
        editor.innerHTML = getXrayHtml(text) || '';
    }

    function renderMinimap(text) {
        minimap.innerHTML = getXrayHtml(text);
    }
    
    function getXrayHtml(text) {
        let html = '';
        for (const char of [...text]) {
            const type = getCharType(char).toLowerCase();
            const safeChar = char.replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>');
            html += `<span class="xray-${type}">${safeChar}</span>`;
        }
        return html;
    }

    function applyXrayToHtml(htmlContent) {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = htmlContent;

        function traverse(node) {
            if (node.nodeType === Node.TEXT_NODE) {
                if (node.textContent.trim() === '') return;
                const parent = node.parentNode;
                const fragment = document.createDocumentFragment();
                const text = node.textContent;
                
                let newHtml = '';
                for (const char of [...text]) {
                    const type = getCharType(char).toLowerCase();
                    const safeChar = char.replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>');
                    newHtml += `<span class="xray-${type}">${safeChar}</span>`;
                }
                
                // Create a temporary element to parse the new HTML
                const tempSpan = document.createElement('span');
                tempSpan.innerHTML = newHtml;
                
                // Append new nodes to the fragment
                while(tempSpan.firstChild) {
                    fragment.appendChild(tempSpan.firstChild);
                }
                
                parent.replaceChild(fragment, node);
            } else if (node.nodeType === Node.ELEMENT_NODE) {
                // Create a static copy of child nodes to iterate over
                const children = Array.from(node.childNodes);
                for (const child of children) {
                    traverse(child);
                }
            }
        }

        traverse(tempDiv);
        return tempDiv.innerHTML;
    }

    function renderPreview(text, isXrayActive) {
        let html = marked(text);
        if (isXrayActive) {
            html = applyXrayToHtml(html);
        }
        editor.innerHTML = html;
    }

    // --- Markdown & Selection Utilities ---
    function handleSelectionChange() {
        const selection = window.getSelection();

        if (editor.contains(selection.anchorNode)) {
            lastKnownSelection = saveSelection(editor);
        }
        

        if (selection.isCollapsed || !editor.contains(selection.anchorNode)) {
            markdownToolbar.classList.add('toolbar-hidden');
            return;
        }
        
        const range = selection.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        markdownToolbar.classList.remove('toolbar-hidden');
        
        const toolbarRect = markdownToolbar.getBoundingClientRect();
        const editorRect = editor.getBoundingClientRect();
        let top = rect.top - toolbarRect.height - 8;
        if (top < editorRect.top) { top = rect.bottom + 8; }
        let left = rect.left + (rect.width / 2) - (toolbarRect.width / 2);
        if (left < editorRect.left) { left = editorRect.left + 5; }
        if (left + toolbarRect.width > editorRect.right) { left = editorRect.right - toolbarRect.width - 5; }
        markdownToolbar.style.top = `${top}px`;
        markdownToolbar.style.left = `${left}px`;
    }

    function handleToolbarClick(event) {
        event.preventDefault();
        const command = event.target.closest('button')?.dataset.command;
        if (!command) return;
        
        const selection = window.getSelection();
        if (selection.isCollapsed) return;
        const selectedText = selection.toString();
        const { newText } = getFormattedText(command, selectedText);
        document.execCommand('insertText', false, newText);
        markdownToolbar.classList.add('toolbar-hidden');
    }

    function getFormattedText(command, selectedText) {
        let newText;
        switch (command) {
            case 'bold': newText = `**${selectedText}**`; break;
            case 'italic': newText = `*${selectedText}*`; break;
            case 'strike': newText = `~~${selectedText}~~`; break;
            case 'quote': newText = `> ${selectedText}`; break;
            case 'list': newText = `- ${selectedText}`; break;
            case 'code': newText = `\`${selectedText}\``; break;
            case 'codeBlock': newText = `\`\`\`\n${selectedText}\n\`\`\``; break;
            case 'link': 
                const url = prompt("Enter the URL:", "https://");
                if (url) newText = `[${selectedText}](${url})`;
                else newText = selectedText;
                break;
            default: newText = selectedText; break;
        }
        return { newText };
    }

    function clearEditor() {
        editor.innerHTML = '';
        rawMarkdown = '';
        updateHistory('');
        updateAll();
    }
 
    function saveSelection(containerEl) {
        const selection = window.getSelection();
        if (selection.rangeCount === 0) return null;
        const range = selection.getRangeAt(0);
        const preSelectionRange = range.cloneRange();
        preSelectionRange.selectNodeContents(containerEl);
        preSelectionRange.setEnd(range.startContainer, range.startOffset);
        const start = preSelectionRange.toString().length;
        return {
            start: start,
            end: start + range.toString().length
        };
    }

    function restoreSelection(containerEl, savedSel) {
        if (!savedSel) return;
        let charIndex = 0;
        const range = document.createRange();
        range.setStart(containerEl, 0);
        range.collapse(true);
        const nodeStack = [containerEl];
        let node, foundStart = false;
        let stop = false;

        while (!stop && (node = nodeStack.pop())) {
            if (node.nodeType === 3) {
                const nextCharIndex = charIndex + node.length;
                if (!foundStart && savedSel.start >= charIndex && savedSel.start <= nextCharIndex) {
                    range.setStart(node, savedSel.start - charIndex);
                    foundStart = true;
                }
                if (foundStart && savedSel.end >= charIndex && savedSel.end <= nextCharIndex) {
                    range.setEnd(node, savedSel.end - charIndex);
                    stop = true;
                }
                charIndex = nextCharIndex;
            } else {
                let i = node.childNodes.length;
                while (i--) {
                    nodeStack.push(node.childNodes[i]);
                }
            }
        }
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
    }
});