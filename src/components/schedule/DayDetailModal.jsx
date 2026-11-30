import { useRef, useState } from 'react'
import { getHoliday } from '../../lib/holidays'
import { SHIFT_COLORS, eventColor, masterId, isEventOnDay, eventTimeLabel, sortDayEvents, toDateStr } from '../../lib/schedule'
import Modal from '../Modal'
import styles from './Schedule.module.css'

function shiftDate(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00`)
  d.setDate(d.getDate() + days)
  return toDateStr(d)
}

export default function DayDetailModal({ dateStr, events, memberColorMap, unreadMap = {}, onEventClick, onChangeDate, onQuickAdd, onAdd, onClose }) {
  const date = new Date(`${dateStr}T00:00:00`)
  const dayEvents = sortDayEvents(events.filter(e => isEventOnDay(e, date)))
  const label = date.toLocaleDateString('ja-JP', { month: 'long', day: 'numeric', weekday: 'short' })
  const holiday = getHoliday(dateStr)

  const [quickTitle, setQuickTitle] = useState('')
  const [adding, setAdding] = useState(false)

  async function handleQuickAdd(e) {
    e.preventDefault()
    if (!quickTitle.trim() || adding) return
    setAdding(true)
    const ok = await onQuickAdd(quickTitle)
    setAdding(false)
    if (ok) setQuickTitle('')
  }

  // 左右スワイプで前後の日へ
  const touchRef = useRef(null)
  function onTouchStart(e) {
    const t = e.touches[0]
    touchRef.current = { x: t.clientX, y: t.clientY }
  }
  function onTouchEnd(e) {
    const s = touchRef.current
    touchRef.current = null
    if (!s) return
    const t = e.changedTouches[0]
    const dx = t.clientX - s.x
    const dy = t.clientY - s.y
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) onChangeDate(shiftDate(dateStr, dx < 0 ? 1 : -1))
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={
        <span className={styles.dayTitle}>
          <button type="button" className={styles.dayNavBtn} onClick={() => onChangeDate(shiftDate(dateStr, -1))} aria-label="前の日">‹</button>
          <span className={styles.dayTitleText}>
            {label}{holiday && <span className={styles.dayHolidayTag}>{holiday}</span>}
          </span>
          <button type="button" className={styles.dayNavBtn} onClick={() => onChangeDate(shiftDate(dateStr, 1))} aria-label="次の日">›</button>
        </span>
      }
      variant="plain"
      size="auto"
      className={styles.sheet}
    >
      <div className={styles.dayList} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {dayEvents.length === 0 ? (
          <p className={styles.dayEmpty}>予定はありません</p>
        ) : (
          dayEvents.map(ev => (
            <button
              key={ev.id}
              className={styles.dayRow}
              style={{ '--chip-color': ev.shift_type ? (SHIFT_COLORS[ev.shift_type] ?? '#8E81B5') : eventColor(ev, memberColorMap) }}
              onClick={() => onEventClick(ev)}
            >
              <span className={styles.dayRowBar} />
              <span className={styles.dayRowTime}>{ev.shift_type ? ev.shift_type : eventTimeLabel(ev)}</span>
              <span className={styles.dayRowBody}>
                <span className={styles.dayRowTitle}>
                  {unreadMap[masterId(ev)] && <span className={styles.unreadDot} aria-label="新着コメント" />}
                  {ev.is_occurrence && <span className={styles.recurBadge} aria-hidden="true">↻</span>}
                  {ev.title}
                </span>
                {(ev.member?.name || ev.location) && (
                  <span className={styles.dayRowMember}>
                    {[ev.member?.name, ev.location && `📍 ${ev.location}`].filter(Boolean).join('　')}
                  </span>
                )}
              </span>
              <span
                className={styles.memberAvatar}
                style={{ '--avatar-color': ev.member_id ? (memberColorMap[ev.member_id] ?? 'var(--gray-400)') : 'var(--gray-400)' }}
                title={ev.member?.name ?? '家族全員'}
                aria-label={ev.member?.name ?? '家族全員'}
              >
                {ev.member?.name ? [...ev.member.name][0] : '全'}
              </span>
            </button>
          ))
        )}
      </div>
      <form className={styles.quickAdd} onSubmit={handleQuickAdd}>
        <input
          className={styles.quickAddInput}
          value={quickTitle}
          onChange={e => setQuickTitle(e.target.value)}
          placeholder="予定を入力（例: 15:00 歯医者）"
          aria-label="この日に予定をすばやく追加"
          maxLength={100}
          enterKeyHint="done"
        />
        <button type="submit" className={styles.quickAddBtn} disabled={!quickTitle.trim() || adding}>
          {adding ? '追加中' : '追加'}
        </button>
      </form>
      <button type="button" className={styles.quickAddMore} onClick={() => onAdd(quickTitle.trim())}>
        時間・メンバー・繰り返しなどを決めて追加 ›
      </button>
    </Modal>
  )
}
