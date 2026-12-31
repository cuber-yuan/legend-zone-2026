// Shared by the homepage and Bot details; values are escaped before markup.
window.MatchTable = (() => {
    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, char => ({'&':"&amp;",'<':"&lt;",'>':"&gt;",'"':"&quot;","'":'&#39;'}[char]));
    }
    const escapeAttr = escapeHtml;
    const GLYPH = {
        bot: 'M9 10h.01M15 10h.01M8.5 15h7M12 3v2m-6 4H4m16 0h-2M6.75 7.5h10.5a2.25 2.25 0 0 1 2.25 2.25v6a2.25 2.25 0 0 1-2.25 2.25H6.75A2.25 2.25 0 0 1 4.5 15.75v-6A2.25 2.25 0 0 1 6.75 7.5Z',
        human: 'M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.997 0A17.733 17.733 0 0 0 12 19.5c-1.677 0-3.277.23-4.798.618Z',
        empty: 'M6 12h12'
    };
    function glyphSvg(kind, attrs) {
        return `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.7" stroke="currentColor" aria-hidden="true"${attrs}><path stroke-linecap="round" stroke-linejoin="round" d="${GLYPH[kind]}"/></svg>`;
    }

    // Compact player name card used in the Latest Matches table.
    // Bots jump to /bot/<id>, people to /profile/<username>; both are links.
    // The winner's card carries a small green "W" corner badge.
    // The version renders in a smaller, lighter font than the bot name.
    function playerCard(name, isWinner, tone, botId, version, isHuman, rating) {
        if (!name) return '';
        const tones = {
            blue: 'bg-blue-100 text-blue-800 hover:bg-blue-200',
            purple: 'bg-purple-100 text-purple-800 hover:bg-purple-200'
        };
        // Bot ratings control their tone; humans keep their existing colors.
        const cls = isHuman ? (tones[tone] || tones.blue) : 'lm-bot-chip bot-rating-label';
        const hasRating = typeof rating === 'number' && Number.isFinite(rating);
        const ratingAttr = isHuman ? '' : ` data-bot-rating="${hasRating ? rating : ''}"`;
        const ratingTitle = !isHuman && hasRating ? I18n.t(" · Current rating: {0}", rating.toFixed(2)) : '';
        const glyph = glyphSvg(isHuman ? 'human' : 'bot', " class=\"w-3.5 h-3.5 mr-1 opacity-80 flex-none\"");
        const badge = isWinner
            ? `<span class="absolute -top-1.5 -right-1.5 flex items-center justify-center w-4 h-4 rounded-full bg-green-500 text-white text-[10px] font-bold shadow" title="${I18n.t("Winner")}">W</span>`
            : '';
        const versionHtml = version ? `<span class="ml-1 text-xs font-normal opacity-70 flex-none">v${escapeHtml(version)}</span>` : '';
        // The name is the only unbounded part of the chip, so it gets its own box
        // for the ellipsis rule to act on; glyph and version never shrink.
        const inner = `${glyph}<span class="lm-pname">${escapeHtml(name)}</span>${versionHtml}${badge}`;
        // Old rows recorded the seat as the literal "HUMAN" and never stored who it
        // was, so there is no profile to open for those.
        const href = botId ? I18n.url(`/bot/${encodeURIComponent(botId)}`)
            : (isHuman && name !== 'HUMAN' ? I18n.url(`/profile/${encodeURIComponent(name)}`) : null);
        if (href) {
            const label = botId ? I18n.t("View bot") : I18n.t("View profile");
            return `<a href="${escapeAttr(href)}"${ratingAttr} class="lm-chip relative inline-flex items-center px-2.5 py-1 rounded-full ${cls} text-sm font-medium whitespace-nowrap transition-colors" title="${escapeAttr(label + ' — ' + name + ratingTitle)}">${inner}</a>`;
        }
        return `<span${ratingAttr} class="lm-chip relative inline-flex items-center px-2.5 py-1 rounded-full ${cls} text-sm font-medium whitespace-nowrap"${ratingTitle ? ` title="${escapeAttr('Current rating: ' + rating.toFixed(2))}"` : ''}>${inner}</span>`;
    }

    function ratingChange(delta) {
        if (typeof delta !== 'number' || !Number.isFinite(delta)) {
            return `<span class="lm-rating lm-rating-neutral" title="${I18n.t("Rating change unavailable")}">-</span>`;
        }
        const rounded = Number(delta.toFixed(2));
        const tone = rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'neutral';
        const label = rounded > 0 ? '+' + rounded.toFixed(2) : rounded === 0 ? '0.00' : rounded.toFixed(2);
        return `<span class="lm-rating lm-rating-${tone}">${label}</span>`;
    }

    const GAME_SLUGS = {
        'Gomoku': 'gomoku',
        'Tic Tac Toe': 'tictactoe',
        'Connect Four': 'connect4',
        'Snake': 'snake',
        'Mini Snake': 'msnake',
        'Tank Battle': 'tank'
    };

    const GAME_ICON_PATHS = {
        gomoku: '<path d="M5 9h22M5 16h22M5 23h22M9 5v22M16 5v22M23 5v22" opacity="0.4"/><circle cx="9" cy="9" r="3" fill="currentColor"/><circle cx="16" cy="16" r="3" fill="currentColor"/><circle cx="23" cy="16" r="3" fill="#fff"/><circle cx="23" cy="23" r="3" fill="currentColor"/>',
        tictactoe: '<path d="M12 4v24M21 4v24M4 12h24M4 21h24M5 5l4 4M9 5L5 9M14 14l5 5M19 14l-5 5"/><circle cx="25" cy="7" r="2.5"/><circle cx="7" cy="25" r="2.5"/>',
        connect4: '<rect x="4" y="5" width="24" height="21" rx="3"/><path d="M4 28h24"/><circle cx="10" cy="11" r="2"/><circle cx="16" cy="11" r="2"/><circle cx="22" cy="11" r="2"/><circle cx="10" cy="19" r="2" fill="currentColor"/><circle cx="16" cy="19" r="2" fill="currentColor"/><circle cx="22" cy="19" r="2"/>',
        tank: '<rect x="6" y="9" width="20" height="18" rx="4"/><path d="M10 10v16M22 10v16M16 4v9"/><circle cx="16" cy="17" r="4"/><path d="M6 14h4M6 21h4M22 14h4M22 21h4"/>',
        snake: '<path d="M8 25h11a5 5 0 0 0 0-10h-6a5 5 0 0 1 0-10h9" stroke-width="4"/><circle cx="25" cy="5" r="3" fill="currentColor"/><circle cx="26" cy="4" r="0.7" fill="white" stroke="none"/>',
        msnake: '<path d="M8 25h11a5 5 0 0 0 0-10h-6a5 5 0 0 1 0-10h9" stroke-width="4"/><circle cx="25" cy="5" r="3" fill="currentColor"/><circle cx="26" cy="4" r="0.7" fill="white" stroke="none"/>'
    };

    function gameIconSvg(slug) {
        const body = GAME_ICON_PATHS[slug];
        if (!body) return '';
        return `<svg class="lm-game-icon" data-game="${escapeAttr(slug)}" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
    }

    function gameLabel(match) {
        const text = escapeHtml(I18n.t(match.game));
        const slug = match.slug || GAME_SLUGS[match.game];
        const inner = `${gameIconSvg(slug)}<span>${text}</span>`;
        if (!slug) return `<span class="lm-game-label">${inner}</span>`;
        return `<a href="${escapeAttr(I18n.url(`/${encodeURIComponent(slug)}`))}" class="lm-game-link">${inner}</a>`;
    }

    function formatMatchTime(iso) {
        const full = fmtLocal(iso);
        if (!iso) return { label: full, title: '' };
        const d = new Date(iso);
        if (isNaN(d.getTime())) return { label: full, title: iso };
        const now = new Date();
        const diffMs = now.getTime() - d.getTime();
        const pad = n => n < 10 ? '0' + n : n;
        const hhmm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
        if (diffMs >= 0 && diffMs < 60 * 1000) {
            return { label: I18n.t("Just now"), title: full };
        }
        if (diffMs >= 0 && diffMs < 60 * 60 * 1000) {
            return { label: I18n.t("{0}m ago", Math.floor(diffMs / 60000)), title: full };
        }
        const sameDay = (a, b) => a.getFullYear() === b.getFullYear()
            && a.getMonth() === b.getMonth()
            && a.getDate() === b.getDate();
        if (sameDay(d, now)) {
            return { label: hhmm, title: full };
        }
        const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
        if (sameDay(d, yesterday)) {
            return { label: I18n.t("Yesterday {0}", hhmm), title: full };
        }
        return { label: full, title: full };
    }

    function render(tbody, matches, emptyMessage = I18n.t("No matches yet."), {showRatingDelta = false, showStatus = false} = {}) {
        if (!tbody) return;
        tbody.innerHTML = '';
        if (!matches.length) {
            const row = tbody.insertRow();
            row.className = 'lm-empty';
            const cell = row.insertCell();
            cell.colSpan = 4;
            cell.textContent = emptyMessage;
            return;
        }
        matches.forEach(match => {
            // home.py already flattened match.player_1 / player_2 into
            // name strings plus player_1_id / player_1_version fields.
            const p1Card = playerCard(match.player_1, match.winner === 0, 'purple', match.player_1_id, match.player_1_version, match.player_1_is_human, match.player_1_rating);
            const p2Card = playerCard(match.player_2, match.winner === 1, 'purple', match.player_2_id, match.player_2_version, match.player_2_is_human, match.player_2_rating);
            const cards = (Array.isArray(match.players)
                ? match.players.map((p, index) => playerCard(p.name, match.winner === index, 'purple', p.bot_id, p.version, p.type === 'human', p.rating))
                : [p1Card, p2Card]).filter(Boolean);
            const playersStr = cards.length
                ? `<span class="lm-players">${cards.join('')}</span>`
                : "<span class=\"lm-dash\">—</span>";

            const live = match.status === 'playing';
            let replayLink = "<span class=\"lm-dash\">—</span>";
            if (match.status === 'finished' || live) {
                const label = live ? I18n.t("Watch live") : I18n.t("Watch replay");
                // No visible text, so the accessible name comes from aria-label.
                replayLink = `<a href="${I18n.url(`/match/${encodeURIComponent(match.id)}`)}" class="lm-watch${live ? ' live' : ''}" title="${label}" aria-label="${label}">`
                    + (live
                        ? "<svg class=\"w-4 h-4\" fill=\"currentColor\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M8 5v14l11-7z\"/></svg><span class=\"lm-dot\" aria-hidden=\"true\"></span>"
                        : "<svg class=\"w-4 h-4\" fill=\"currentColor\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M8 5v14l11-7z\"/></svg>")
                    + '</a>';
            }

            const time = formatMatchTime(match.created_at);
            const states = {playing: I18n.t("In progress"), finished: I18n.t("Finished"), interrupted: I18n.t("Interrupted")};
            const state = match.display_status || match.status;
            const statusHtml = showStatus && state !== 'finished' ? `<span class="lm-status">${escapeHtml(states[state] || state)}</span>` : '';
            const mobileTimeHtml = time.label ? `<div class="lm-time-mobile" title="${escapeAttr(time.title)}">${escapeHtml(time.label)}</div>` : '';

            tbody.innerHTML += `
                <tr>
                    <td>${showRatingDelta ? ratingChange(match.rating_delta) : gameLabel(match)}${statusHtml}${mobileTimeHtml}</td>
                    <td>${playersStr}</td>
                    <td>${replayLink}</td>
                    <td class="lm-time hidden sm:table-cell" title="${escapeAttr(time.title)}">${escapeHtml(time.label)}</td>
                </tr>
            `;
        });
        BotRating.apply(tbody);
    }
    return { render };
})();
