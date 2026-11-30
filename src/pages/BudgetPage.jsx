import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BsHouseFill } from 'react-icons/bs'
import { IconBudget, IconChart, IconChevronRight, IconPeople, IconTrash } from '../lib/icons'
import { supabase } from '../lib/supabase'
import { useFamilyData, unwrap } from '../hooks/useFamilyData'
import { useAuth } from '../contexts/AuthContext'
import BottomNav from '../components/BottomNav'
import LoadingSpinner from '../components/LoadingSpinner'
import ErrorNotice from '../components/ErrorNotice'
import Modal from '../components/Modal'
import ConfirmDialog from '../components/ConfirmDialog'
import Toast from '../components/Toast'
import styles from './BudgetPage.module.css'

export default function BudgetPage() {
  const { familyMember } = useAuth()
  const navigate = useNavigate()
  const [view, setView] = useState('category')
  const [showAddCategory, setShowAddCategory] = useState(false)
  const [showAddEntry, setShowAddEntry] = useState(null) // null | true | categoryId string
  const [editEntry, setEditEntry] = useState(null)
  const [confirmCategory, setConfirmCategory] = useState(null)
  const [toast, setToast] = useState(null)

  const {
    data: { categories, entries, members },
    loading,
    error: loadError,
    refetch: fetchAll,
  } = useFamilyData(
    async familyId => {
      const [categories, entries, members] = await Promise.all([
        unwrap(supabase.from('budget_categories').select('*').eq('family_id', familyId).order('sort_order').order('created_at')),
        unwrap(supabase.from('budget_entries').select('*, budget_categories(name), family_members(id, name)').eq('family_id', familyId)),
        unwrap(supabase.from('family_members').select('id, name').eq('family_id', familyId)),
      ])
      return { categories, entries, members }
    },
    ['budget_categories', 'budget_entries'],
    { categories: [], entries: [], members: [] },
  )

  async function handleAddCategory(name) {
    const maxOrder = categories.reduce((m, c) => Math.max(m, c.sort_order), -1)
    const { error } = await supabase.from('budget_categories').insert({
      family_id: familyMember.family_id,
      name: name.trim(),
      sort_order: maxOrder + 1,
    })
    if (!error) await fetchAll()
    return error
  }

  async function handleDeleteCategory(category) {
    // 費目だけ消すと予算が「不明」として合計に残るため、先に紐づく予算を消す
    const { error: entriesError } = await supabase.from('budget_entries').delete().eq('category_id', category.id)
    const { error } = entriesError
      ? { error: entriesError }
      : await supabase.from('budget_categories').delete().eq('id', category.id)
    if (error) {
      console.error('費目削除エラー:', error)
      setToast({ message: '費目を削除できませんでした。通信状況を確認してもう一度お試しください。', variant: 'error' })
    }
    await fetchAll()
  }

  async function handleSaveEntry(data, entryId) {
    const { error } = entryId
      ? await supabase.from('budget_entries').update({
        category_id: data.categoryId,
        member_id: data.memberId || null,
        amount: Number(data.amount),
        note: data.note?.trim() || null,
      }).eq('id', entryId)
      : await supabase.from('budget_entries').insert({
        family_id: familyMember.family_id,
        category_id: data.categoryId,
        member_id: data.memberId || null,
        amount: Number(data.amount),
        note: data.note?.trim() || null,
      })
    if (error) {
      console.error('予算保存エラー:', error)
      return error
    }
    await fetchAll()
    return null
  }

  async function handleDeleteEntry(id) {
    const { error } = await supabase.from('budget_entries').delete().eq('id', id)
    if (error) {
      console.error('予算削除エラー:', error)
      return error
    }
    await fetchAll()
    return null
  }

  const totalAmount = entries.reduce((sum, e) => sum + e.amount, 0)

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <button className={styles.backBtn} onClick={() => navigate('/')} aria-label="ホームへ戻る">
          <BsHouseFill />
        </button>
        <h1 className={styles.headerTitle}><IconBudget className={styles.headerTitleIcon} /> 予算管理</h1>
        <button
          className={styles.addBtn}
          onClick={() => setShowAddEntry(true)}
          disabled={categories.length === 0}
          title={categories.length === 0 ? '先に費目を追加してください' : '予算を追加'}
        >
          ＋ 追加
        </button>
      </header>

      <div className={styles.viewTabs}>
        {[['category', 'カテゴリ別'], ['member', 'メンバー別'], ['total', '全体']].map(([v, label]) => (
          <button
            key={v}
            className={`${styles.viewTab} ${view === v ? styles.viewTabActive : ''}`}
            onClick={() => setView(v)}
          >
            {label}
          </button>
        ))}
      </div>

      <main className={styles.main}>
        {loading ? (
          <LoadingSpinner inline />
        ) : loadError ? (
          <ErrorNotice onRetry={fetchAll} />
        ) : view === 'category' ? (
          <CategoryView
            categories={categories}
            entries={entries}
            members={members}
            onAddCategory={() => setShowAddCategory(true)}
            onDeleteCategory={setConfirmCategory}
            onAddEntry={categoryId => setShowAddEntry(categoryId)}
            onEditEntry={setEditEntry}
          />
        ) : view === 'member' ? (
          <MemberView
            members={members}
            entries={entries}
            categories={categories}
            onEditEntry={setEditEntry}
          />
        ) : (
          <TotalView
            categories={categories}
            entries={entries}
            members={members}
            totalAmount={totalAmount}
          />
        )}
      </main>

      {showAddCategory && (
        <AddCategoryModal
          onSubmit={async name => {
            const err = await handleAddCategory(name)
            if (!err) setShowAddCategory(false)
            return err
          }}
          onClose={() => setShowAddCategory(false)}
        />
      )}

      {showAddEntry !== null && (
        <EntryModal
          categories={categories}
          members={members}
          initialCategoryId={typeof showAddEntry === 'string' ? showAddEntry : null}
          onSubmit={async data => {
            const err = await handleSaveEntry(data, null)
            if (!err) setShowAddEntry(null)
            return err
          }}
          onClose={() => setShowAddEntry(null)}
        />
      )}

      {editEntry && (
        <EntryModal
          categories={categories}
          members={members}
          initialData={editEntry}
          onSubmit={async data => {
            const err = await handleSaveEntry(data, editEntry.id)
            if (!err) setEditEntry(null)
            return err
          }}
          onDelete={async () => {
            const err = await handleDeleteEntry(editEntry.id)
            if (!err) setEditEntry(null)
            return err
          }}
          onClose={() => setEditEntry(null)}
        />
      )}

      <ConfirmDialog
        open={!!confirmCategory}
        title={`「${confirmCategory?.name ?? ''}」を削除しますか？`}
        message={(() => {
          const count = confirmCategory ? entries.filter(e => e.category_id === confirmCategory.id).length : 0
          return count > 0
            ? `この費目の予算 ${count}件 も一緒に削除されます。この操作は取り消せません。`
            : 'この操作は取り消せません。'
        })()}
        confirmLabel="削除する"
        onConfirm={() => {
          const target = confirmCategory
          setConfirmCategory(null)
          handleDeleteCategory(target)
        }}
        onCancel={() => setConfirmCategory(null)}
      />

      {toast && (
        <Toast message={toast.message} variant={toast.variant} onClose={() => setToast(null)} />
      )}

      <BottomNav />
    </div>
  )
}

// ── カテゴリ別ビュー ──────────────────────────────────────
function CategoryView({ categories, entries, members, onAddCategory, onDeleteCategory, onAddEntry, onEditEntry }) {
  const memberMap = Object.fromEntries(members.map(m => [m.id, m.name]))
  const totalAmount = entries.reduce((sum, e) => sum + e.amount, 0)

  if (categories.length === 0) {
    return (
      <div className={styles.empty}>
        <span className={styles.emptyIcon}><IconChart /></span>
        <p>費目がまだありません</p>
        <p className={styles.emptyDesc}>水道代・食費など月々の固定費を登録しましょう</p>
        <button className={styles.emptyBtn} onClick={onAddCategory}>費目を追加する</button>
      </div>
    )
  }

  return (
    <div className={styles.listWrapper}>
      {categories.map(cat => {
        const catEntries = entries.filter(e => e.category_id === cat.id)
        const catTotal = catEntries.reduce((s, e) => s + e.amount, 0)
        return (
          <div key={cat.id} className={styles.categoryCard}>
            <div className={styles.categoryHeader}>
              <span className={styles.categoryName}>{cat.name}</span>
              <div className={styles.categoryRight}>
                <span className={styles.categoryTotal}>¥{catTotal.toLocaleString()}</span>
                <button
                  type="button"
                  className={styles.categoryDeleteBtn}
                  onClick={() => onDeleteCategory(cat)}
                  aria-label={`${cat.name}を削除`}
                >
                  <IconTrash aria-hidden="true" />
                </button>
              </div>
            </div>
            {catEntries.length === 0 ? (
              <p className={styles.categoryEmpty}>エントリがありません</p>
            ) : (
              <ul className={styles.entryList}>
                {catEntries.map(entry => (
                  <li key={entry.id}>
                    <button type="button" className={styles.entryRow} onClick={() => onEditEntry(entry)}>
                      <span className={styles.entryMember}>
                        {entry.member_id ? (memberMap[entry.member_id] ?? '不明') : '共通'}
                      </span>
                      <span className={styles.entryNote}>{entry.note}</span>
                      <span className={styles.entryAmount}>¥{entry.amount.toLocaleString()}</span>
                      <IconChevronRight className={styles.entryChevron} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button className={styles.addEntryBtn} onClick={() => onAddEntry(cat.id)}>
              ＋ エントリを追加
            </button>
          </div>
        )
      })}

      <div className={styles.totalBlock}>
        <div className={styles.totalRow}>
          <span className={styles.totalLabel}>月額合計</span>
          <span className={styles.totalAmount}>¥{totalAmount.toLocaleString()}</span>
        </div>
        {entries.length > 0 && members.length > 0 && (
          <div className={styles.memberSubtotals}>
            {(() => {
              const sharedTotal = entries.filter(e => e.member_id === null).reduce((s, e) => s + e.amount, 0)
              const perPerson = Math.floor(sharedTotal / members.length)
              return members.map(m => {
                const personal = entries.filter(e => e.member_id === m.id).reduce((s, e) => s + e.amount, 0)
                return (
                  <div key={m.id} className={styles.memberSubtotalRow}>
                    <span className={styles.memberSubtotalName}>{m.name}</span>
                    <span className={styles.memberSubtotalAmount}>¥{(personal + perPerson).toLocaleString()}</span>
                  </div>
                )
              })
            })()}
          </div>
        )}
      </div>

      <button className={styles.addCategoryBtn} onClick={onAddCategory}>
        ＋ 費目を追加
      </button>
    </div>
  )
}

// ── メンバー別ビュー ──────────────────────────────────────
function MemberView({ members, entries, categories, onEditEntry }) {
  const categoryMap = Object.fromEntries(categories.map(c => [c.id, c.name]))

  const sharedEntries = entries.filter(e => e.member_id === null)
  const sharedTotal = sharedEntries.reduce((s, e) => s + e.amount, 0)
  const perPerson = members.length > 0 ? Math.floor(sharedTotal / members.length) : 0

  const totalAmount = entries.reduce((sum, e) => sum + e.amount, 0)

  if (entries.length === 0) {
    return (
      <div className={styles.empty}>
        <span className={styles.emptyIcon}><IconPeople /></span>
        <p>予算がまだ登録されていません</p>
      </div>
    )
  }

  return (
    <div className={styles.listWrapper}>
      {members.map(m => {
        const personalEntries = entries.filter(e => e.member_id === m.id)
        const personalTotal = personalEntries.reduce((s, e) => s + e.amount, 0)
        const memberTotal = personalTotal + perPerson
        return (
          <div key={m.id} className={styles.categoryCard}>
            <div className={styles.categoryHeader}>
              <span className={styles.categoryName}>{m.name}</span>
              <span className={styles.categoryTotal}>¥{memberTotal.toLocaleString()}</span>
            </div>
            <ul className={styles.entryList}>
              {personalEntries.map(entry => (
                <li key={entry.id}>
                  <button type="button" className={styles.entryRow} onClick={() => onEditEntry(entry)}>
                    <span className={styles.entryMember}>{categoryMap[entry.category_id] ?? '不明'}</span>
                    <span className={styles.entryNote}>{entry.note}</span>
                    <span className={styles.entryAmount}>¥{entry.amount.toLocaleString()}</span>
                    <IconChevronRight className={styles.entryChevron} aria-hidden="true" />
                  </button>
                </li>
              ))}
              {perPerson > 0 && (
                <li className={`${styles.entryRow} ${styles.entryRowShared}`}>
                  <span className={styles.entryMember}>共通按分</span>
                  <span className={styles.entryNote}>
                    {sharedEntries.length}件 ÷ {members.length}人
                  </span>
                  <span className={styles.entryAmount}>¥{perPerson.toLocaleString()}</span>
                </li>
              )}
            </ul>
          </div>
        )
      })}

      <div className={styles.totalRow}>
        <span className={styles.totalLabel}>月額合計</span>
        <span className={styles.totalAmount}>¥{totalAmount.toLocaleString()}</span>
      </div>
    </div>
  )
}

// ── 全体ビュー ────────────────────────────────────────────
function TotalView({ categories, entries, members, totalAmount }) {
  const byCategory = categories
    .map(cat => ({
      name: cat.name,
      total: entries.filter(e => e.category_id === cat.id).reduce((s, e) => s + e.amount, 0),
    }))
    .filter(c => c.total > 0)

  const sharedTotal = entries.filter(e => e.member_id === null).reduce((s, e) => s + e.amount, 0)
  const perPerson = members.length > 0 ? Math.floor(sharedTotal / members.length) : 0

  const byMember = members.map(m => ({
    name: m.name,
    total: entries.filter(e => e.member_id === m.id).reduce((s, e) => s + e.amount, 0) + perPerson,
  })).filter(m => m.total > 0)

  if (totalAmount === 0) {
    return (
      <div className={styles.empty}>
        <span className={styles.emptyIcon}><IconChart /></span>
        <p>予算がまだ登録されていません</p>
      </div>
    )
  }

  return (
    <div className={styles.listWrapper}>
      <div className={styles.totalHero}>
        <p className={styles.totalHeroLabel}>月額合計</p>
        <p className={styles.totalHeroAmount}>¥{totalAmount.toLocaleString()}</p>
      </div>

      {byCategory.length > 0 && (
        <div className={styles.summaryCard}>
          <h3 className={styles.summaryTitle}>カテゴリ別</h3>
          {byCategory.map(c => (
            <div key={c.name} className={styles.summaryRow}>
              <span className={styles.summaryLabel}>{c.name}</span>
              <span className={styles.summaryAmount}>¥{c.total.toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}

      {byMember.length > 0 && (
        <div className={styles.summaryCard}>
          <h3 className={styles.summaryTitle}>メンバー別</h3>
          {byMember.map(m => (
            <div key={m.name} className={styles.summaryRow}>
              <span className={styles.summaryLabel}>{m.name}</span>
              <span className={styles.summaryAmount}>¥{m.total.toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── 費目追加モーダル ──────────────────────────────────────
function AddCategoryModal({ onSubmit, onClose }) {
  const [name, setName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    if (!name.trim()) return
    setSubmitting(true)
    setError('')
    const err = await onSubmit(name.trim())
    if (err) setError('追加に失敗しました')
    setSubmitting(false)
  }

  return (
    <Modal open onClose={onClose} title="費目を追加">
      <form onSubmit={handleSubmit} className={styles.form}>
        <label className={styles.label}>
          費目名
          <input
            className={styles.input}
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="例: 水道代、食費、通信費..."
            maxLength={50}
            autoFocus
            required
          />
        </label>
        {error && <p className={styles.errorMsg}>{error}</p>}
        <div className={styles.formBtns}>
          <button type="button" className={styles.cancelBtn} onClick={onClose}>キャンセル</button>
          <button type="submit" className={styles.saveBtn} disabled={submitting || !name.trim()}>
            {submitting ? '追加中...' : '追加'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ── 予算エントリ追加/編集モーダル ─────────────────────────
function EntryModal({ categories, members, initialCategoryId, initialData, onSubmit, onDelete, onClose }) {
  const isEdit = !!initialData
  const [categoryId, setCategoryId] = useState(
    initialData?.category_id ?? initialCategoryId ?? categories[0]?.id ?? ''
  )
  const [memberId, setMemberId] = useState(initialData?.member_id ?? '')
  const [amount, setAmount] = useState(initialData?.amount?.toString() ?? '')
  const [note, setNote] = useState(initialData?.note ?? '')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    if (!categoryId || !amount) return
    setSubmitting(true)
    setError('')
    const err = await onSubmit({ categoryId, memberId: memberId || null, amount, note })
    if (err) setError('保存できませんでした。通信状況を確認してもう一度お試しください。')
    setSubmitting(false)
  }

  async function handleDelete() {
    setConfirmingDelete(false)
    setSubmitting(true)
    setError('')
    const err = await onDelete()
    if (err) setError('削除できませんでした。通信状況を確認してもう一度お試しください。')
    setSubmitting(false)
  }

  return (
    <Modal open onClose={onClose} title={isEdit ? '予算を編集' : '予算を追加'}>
      <form onSubmit={handleSubmit} className={styles.form}>
        <label className={styles.label}>
          費目
          <select
            className={styles.input}
            value={categoryId}
            onChange={e => setCategoryId(e.target.value)}
            required
          >
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className={styles.label}>
          負担者
          <select
            className={styles.input}
            value={memberId}
            onChange={e => setMemberId(e.target.value)}
          >
            <option value="">共通（家族全体）</option>
            {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
        <label className={styles.label}>
          金額（円）
          <input
            className={styles.input}
            type="number"
            inputMode="numeric"
            value={amount}
            onChange={e => setAmount(e.target.value)}
            placeholder="例: 5000"
            min={0}
            max={9999999}
            required
          />
        </label>
        <label className={styles.label}>
          メモ（任意）
          <input
            className={styles.input}
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="例: 毎月27日引き落とし"
            maxLength={100}
          />
        </label>
        {error && <p className={styles.errorMsg} role="alert">{error}</p>}
        <div className={styles.formBtns}>
          {isEdit && onDelete && (
            <button type="button" className={styles.deleteBtn} onClick={() => setConfirmingDelete(true)} disabled={submitting}>
              削除
            </button>
          )}
          <button type="button" className={styles.cancelBtn} onClick={onClose}>キャンセル</button>
          <button type="submit" className={styles.saveBtn} disabled={submitting || !categoryId || !amount}>
            {submitting ? '保存中...' : '保存'}
          </button>
        </div>
      </form>
      <ConfirmDialog
        open={confirmingDelete}
        title="この予算を削除しますか？"
        message={`¥${Number(initialData?.amount ?? 0).toLocaleString()} の予算を削除します。この操作は取り消せません。`}
        confirmLabel="削除する"
        onConfirm={handleDelete}
        onCancel={() => setConfirmingDelete(false)}
      />
    </Modal>
  )
}
