import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, peso } from '../api.js'
import { useCart } from '../context/CartContext.jsx'
import { branchCoords, sortByDistance } from '../data/geo.js'
import {
  PillIcon,
  LayoutGridIcon,
  ThermometerIcon,
  LeafIcon,
  WindIcon,
  ShieldCheckIcon,
  HeartPulseIcon,
  GaugeIcon,
  DropletIcon,
  SoupIcon,
  SparklesIcon,
  BeakerIcon,
  EyeIcon,
  BugIcon,
} from '../components/Icons.jsx'
import Pager from '../components/Pager.jsx'
import ContactFields from '../components/ContactFields.jsx'
import { contactProblem, normalizeMobile } from '../contact.js'
import FooterPage from '../components/FooterPage.jsx'
import BranchFinder from '../components/BranchFinder.jsx'
import { shortBranchName } from '../data/branches.js'


/**
 * Where else can someone get this medicine? Ranked by distance from the
 * branch they picked, so the suggestion is the closest realistic option
 * rather than an arbitrary branch across the country.
 */
function nearestAlternative(product, pharmacies, currentBranch) {
  if (!product.available_at?.length) return null
  const options = pharmacies.filter((p) => product.available_at.includes(p.id))
  if (options.length === 0) return null

  const from = currentBranch && branchCoords(currentBranch)
  if (!from) return options[0]

  const ranked = sortByDistance(options, from)
  return ranked[0] || options[0]
}

function StockLine({ product, pharmacies, branch, onSwitchBranch }) {
  if (product.stock === null) return null // no branch chosen yet

  if (product.stock > 0) {
    return product.stock <= 5 ? (
      <p className="stock-line stock-low">Only {product.stock} left here</p>
    ) : (
      <p className="stock-line stock-ok">{product.stock} in stock</p>
    )
  }

  const alt = nearestAlternative(product, pharmacies, branch)
  if (!alt) return <p className="stock-line stock-out">Out of stock at all branches</p>

  return (
    <p className="stock-line stock-out">
      Out of stock here —{' '}
      <button type="button" className="link-btn" onClick={() => onSwitchBranch(alt.id)}>
        available at {alt.name.replace(/^Life Saver (Medical Services|Pharmacy) - /, '')}
        {Number.isFinite(alt.distanceKm) && alt.distanceKm > 0 && `, ${Math.round(alt.distanceKm)} km away`}
      </button>
    </p>
  )
}

/* Medicine categories in the order the sidebar lists them. Categories that
   come from the database but are not listed here go after these, A–Z, and
   "Other" (also used for "General" or no category) is always last. */
const CATEGORY_ICONS = {
  'Pain & Fever': ThermometerIcon,
  'Cough, Cold & Allergy': LeafIcon,
  'Asthma & Breathing': WindIcon,
  'Antibiotics & Infections': ShieldCheckIcon,
  'Heart & Blood Pressure': HeartPulseIcon,
  Cholesterol: GaugeIcon,
  Diabetes: DropletIcon,
  'Stomach & Digestion': SoupIcon,
  'Vitamins & Minerals': SparklesIcon,
  'Skin Care': BeakerIcon,
  'Eye & Ear': EyeIcon,
  Deworming: BugIcon,
}
const CATEGORY_ORDER = Object.keys(CATEGORY_ICONS)
const OTHER = 'Other'
const ALL = 'All medicines'
const PAGE_SIZE = 12

const categoryOf = (p) => {
  const c = (p.category || '').trim()
  return !c || c.toLowerCase() === 'general' ? OTHER : c
}

function CategoryIcon({ category, size = 18 }) {
  const Icon = category === ALL ? LayoutGridIcon : CATEGORY_ICONS[category] || PillIcon
  return <Icon size={size} />
}

function ProductCard({ product: p, branchId, branch, pharmacies, onSwitchBranch, onAdd }) {
  const outHere = branchId && p.stock === 0
  const category = categoryOf(p)
  return (
    <article className={`product-card ${outHere ? 'is-out' : ''}`}>
      <div className="product-top">
        <span className="product-tile" role="img" aria-label={category} title={category}>
          <CategoryIcon category={category} size={18} />
        </span>
        {p.requires_rx && <span className="rx-chip">Prescription required</span>}
      </div>
      <h3>{p.name}</h3>
      {p.generic_name && <p className="product-generic">{p.generic_name}</p>}
      <StockLine product={p} pharmacies={pharmacies} branch={branch} onSwitchBranch={onSwitchBranch} />
      <div className="product-foot">
        <span className="product-price">{peso(p.price)}</span>
        {branchId && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={p.stock === 0}
            onClick={() => onAdd(p)}
            aria-label={p.stock === 0 ? undefined : `Add ${p.name}`}
          >
            {p.stock === 0 ? 'Out of stock' : 'Add'}
          </button>
        )}
      </div>
    </article>
  )
}

function Catalog({ pharmacies, products, mostOrdered, error, branchId, setBranchId, onCheckout }) {
  const cart = useCart()
  const [category, setCategory] = useState(ALL)
  const [search, setSearch] = useState('')
  const [visible, setVisible] = useState(PAGE_SIZE)
  const [catsOpen, setCatsOpen] = useState(false) // phones only

  const branch = pharmacies.find((p) => p.id === branchId) || null

  /* [name, count] for every category that has medicines, in sidebar order. */
  const categories = useMemo(() => {
    const counts = new Map()
    for (const p of products) counts.set(categoryOf(p), (counts.get(categoryOf(p)) || 0) + 1)
    const extra = [...counts.keys()].filter((c) => c !== OTHER && !CATEGORY_ORDER.includes(c)).sort()
    return [...CATEGORY_ORDER, ...extra, OTHER].filter((c) => counts.has(c)).map((c) => [c, counts.get(c)])
  }, [products])

  const query = search.trim().toLowerCase()
  const filtered = products.filter(
    (p) =>
      (category === ALL || categoryOf(p) === category) &&
      (query === '' || `${p.name} ${p.generic_name || ''}`.toLowerCase().includes(query))
  )
  const shown = filtered.slice(0, visible)

  /* Most ordered: only before the shopper searches or picks a category. */
  const popular = useMemo(
    () => mostOrdered.map((id) => products.find((p) => p.id === id)).filter(Boolean).slice(0, 8),
    [mostOrdered, products]
  )
  const showPopular = popular.length > 0 && query === '' && category === ALL

  const chooseCategory = (c) => {
    setCategory(c)
    setVisible(PAGE_SIZE)
    setCatsOpen(false)
  }

  const switchBranch = (id) => {
    setBranchId(id)
    setVisible(PAGE_SIZE)
  }

  const cardProps = { branchId, branch, pharmacies, onSwitchBranch: switchBranch, onAdd: cart.add }
  const listTitle = query ? `Results for “${search.trim()}”` : category

  return (
    <div className="hp-section shop-page">
      <span className="section-eyebrow">Online pharmacy</span>
      <h2>Order Medicines</h2>

      {error && <p className="error-box">{error}</p>}

      <div className="shop-controls">
        <select
          className="shop-branch-select"
          value={branchId || ''}
          onChange={(e) => switchBranch(Number(e.target.value) || null)}
          aria-label="Choose your pharmacy branch"
        >
          <option value="">Choose your pharmacy branch…</option>
          {pharmacies.map((p) => (
            <option key={p.id} value={p.id}>
              {shortBranchName(p.name)} — {p.city}
            </option>
          ))}
        </select>
        <input
          type="search"
          className="shop-search"
          placeholder="Search medicine or generic name…"
          aria-label="Search medicines"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setVisible(PAGE_SIZE)
          }}
        />
      </div>

      {!branchId && (
        <p className="shop-hint">Choose a pharmacy branch first. Prices and stock depend on the branch.</p>
      )}

      <div className="shop-layout">
        <nav className="shop-sidebar" aria-label="Medicine categories">
          <button
            type="button"
            className="shop-cats-toggle"
            aria-expanded={catsOpen}
            aria-controls="shop-cat-list"
            onClick={() => setCatsOpen((o) => !o)}
          >
            <LayoutGridIcon size={18} />
            <span>
              Categories <em>· {category}</em>
            </span>
            <svg className={`shop-cats-chevron ${catsOpen ? 'is-open' : ''}`} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          <h3 className="shop-sidebar-title">Categories</h3>
          <ul id="shop-cat-list" className={`shop-cat-list ${catsOpen ? 'is-open' : ''}`}>
            {[[ALL, products.length], ...categories].map(([c, n]) => (
              <li key={c}>
                <button
                  type="button"
                  className={`shop-cat ${category === c ? 'active' : ''}`}
                  aria-pressed={category === c}
                  onClick={() => chooseCategory(c)}
                >
                  <span className="shop-cat-icon">
                    <CategoryIcon category={c} />
                  </span>
                  <span className="shop-cat-name">{c}</span>
                  <span className="shop-cat-count">{n}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="shop-main">
          {showPopular && (
            <section className="shop-popular" aria-labelledby="shop-popular-title">
              <h3 id="shop-popular-title" className="shop-list-title">Most ordered</h3>
              <div className="shop-popular-row">
                {popular.map((p) => (
                  <ProductCard key={p.id} product={p} {...cardProps} />
                ))}
              </div>
            </section>
          )}

          <div className="shop-list-head">
            <h3 className="shop-list-title">{listTitle}</h3>
            <p className="shop-list-count" aria-live="polite">
              {filtered.length === 1 ? '1 medicine' : `${filtered.length} medicines`}
            </p>
          </div>

          <div className="product-grid">
            {shown.map((p) => (
              <ProductCard key={p.id} product={p} {...cardProps} />
            ))}
          </div>
          {filtered.length === 0 && !error && products.length > 0 && (
            <p className="muted center">No medicines match your search.</p>
          )}

          {filtered.length > shown.length && (
            <div className="shop-more">
              <p className="shop-more-label">
                Showing {shown.length} of {filtered.length}
              </p>
              <button type="button" className="btn btn-secondary" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
                Show more
              </button>
            </div>
          )}
        </div>

        <aside className="cart-panel" aria-label="Your order">
          <h3>Your Order {cart.count > 0 && `(${cart.count})`}</h3>
          {cart.items.length === 0 && <p className="muted">Cart is empty — press "Add" on a medicine.</p>}
          {cart.items.map((i) => (
            <div key={i.product_id} className="cart-row">
              <span>{i.name}</span>
              <span className="qty-controls">
                <button onClick={() => cart.setQty(i.product_id, i.qty - 1)} aria-label={`Remove one ${i.name}`}>−</button>
                {i.qty}
                <button onClick={() => cart.setQty(i.product_id, i.qty + 1)} aria-label={`Add one ${i.name}`}>+</button>
              </span>
            </div>
          ))}
          {cart.items.length > 0 && (
            <>
              <div className="cart-row cart-total">
                <span>Total</span>
                <span>{peso(cart.total)}</span>
              </div>
              <button type="button" className="btn btn-primary" style={{ width: '100%' }} disabled={!branchId} onClick={onCheckout}>
                {branchId ? 'Checkout' : 'Choose a branch first'}
              </button>
            </>
          )}
        </aside>
      </div>
    </div>
  )
}

function Checkout({ branch, onBack, onDone }) {
  const cart = useCart()
  const [form, setForm] = useState({ customer_name: '', phone: '', email: '', philhealth_no: '', notes: '' })
  const [contactMethod, setContactMethod] = useState('mobile')
  const problem = !form.customer_name.trim() ? 'Enter your full name.' : contactProblem({ method: contactMethod, ...form })
  const [paymentMethod, setPaymentMethod] = useState('onsite')
  const [paymentRef, setPaymentRef] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const onlineAvailable = branch && (branch.qr_image_url || branch.gcash_number)

  async function submitOrder(e) {
    e.preventDefault()
    if (problem) return
    setSubmitting(true)
    setError('')
    try {
      const result = await api.post('/orders', {
        branch_id: branch.id,
        items: cart.items,
        payment_method: paymentMethod,
        payment_ref: paymentRef,
        ...form,
        customer_name: form.customer_name.trim(),
        phone: normalizeMobile(form.phone),
        email: form.email.trim(),
      })
      cart.clear()
      onDone(result)
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="hp-section page-narrow">
      <span className="section-eyebrow">Online pharmacy</span>
      <h2>Checkout</h2>
      <p className="picked">
        Pharmacy: <strong>{branch?.name}</strong>{' '}
        <button className="link-btn" onClick={onBack}>back to catalog</button>
      </p>

      <div className="cart-summary">
        {cart.items.map((i) => (
          <div key={i.product_id} className="cart-row">
            <span>{i.qty} × {i.name}</span>
            <span>{peso(i.price * i.qty)}</span>
          </div>
        ))}
        <div className="cart-row cart-total">
          <span>Total</span>
          <span>{peso(cart.total)}</span>
        </div>
      </div>

      {error && <p className="error-box">{error}</p>}

      <form className="form-card" onSubmit={submitOrder}>
        <label>
          Full name *
          <input required value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} />
        </label>
        <ContactFields
          method={contactMethod}
          onMethod={setContactMethod}
          phone={form.phone}
          onPhone={(v) => setForm((f) => ({ ...f, phone: v }))}
          email={form.email}
          onEmail={(v) => setForm((f) => ({ ...f, email: v }))}
        />
        <label>
          PhilHealth number (optional)
          <input value={form.philhealth_no} onChange={(e) => setForm({ ...form, philhealth_no: e.target.value })} />
        </label>
        <label>
          Notes — e.g. prescription details (optional)
          <textarea rows="3" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </label>

        <fieldset className="pay-options">
          <legend>Payment</legend>
          <label className="radio">
            <input type="radio" name="pay" checked={paymentMethod === 'onsite'} onChange={() => setPaymentMethod('onsite')} />
            Pay at the branch (cash / GCash on pickup)
          </label>
          <label className={`radio ${onlineAvailable ? '' : 'disabled'}`}>
            <input
              type="radio"
              name="pay"
              disabled={!onlineAvailable}
              checked={paymentMethod === 'online'}
              onChange={() => setPaymentMethod('online')}
            />
            Pay online now {onlineAvailable ? '' : '— not yet available for this branch'}
          </label>

          {paymentMethod === 'online' && onlineAvailable && (
            <div className="online-pay">
              {branch.qr_image_url && <img src={branch.qr_image_url} alt="Branch payment QR code" className="pay-qr" />}
              {branch.gcash_number && <p>GCash: <strong>{branch.gcash_number}</strong></p>}
              <p className="muted">Scan / send your payment, then enter the reference number from your e-wallet receipt:</p>
              <label>
                Payment reference number *
                <input required value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} />
              </label>
            </div>
          )}
        </fieldset>

        {problem && (
          <p className="wizard-hint" id="checkout-hint">
            {problem}
          </p>
        )}
        <button
          type="submit"
          className="btn btn-primary"
          disabled={submitting || cart.items.length === 0 || !!problem}
          aria-describedby={problem ? 'checkout-hint' : undefined}
        >
          {submitting ? 'Placing order…' : `Place Order — ${peso(cart.total)}`}
        </button>
      </form>
    </div>
  )
}

function Confirmation({ result, branch, onNewOrder }) {
  return (
    <div className="hp-section">
      <div className="confirm-card">
        <PillIcon size={52} className="confirm-icon" />
        <h2>Order Placed!</h2>
        <p>Your reference number:</p>
        <p className="reference">{result.reference}</p>
        <div className="confirm-details">
          <p><strong>{branch?.name}</strong></p>
          <p>Total: <strong>{peso(result.total)}</strong></p>
          <p>
            {result.payment_method === 'online'
              ? result.payment_status === 'for_verification'
                ? 'The branch will verify your payment and prepare your order.'
                : 'Send your payment to the branch account, then track your order.'
              : 'Pay at the branch when you pick up your order.'}
          </p>
        </div>
        <div className="hero-actions" style={{ justifyContent: 'center' }}>
          <Link to="/track" className="btn btn-primary">Track this Order</Link>
          <button type="button" className="btn btn-secondary" onClick={onNewOrder}>New Order</button>
        </div>
      </div>
    </div>
  )
}

export default function Pharmacy() {
  const [params] = useSearchParams()
  const cart = useCart()
  const [pharmacies, setPharmacies] = useState([])
  const [products, setProducts] = useState([])
  const [mostOrdered, setMostOrdered] = useState([])
  const [error, setError] = useState('')
  const [branchId, setBranchId] = useState(params.get('branch') ? Number(params.get('branch')) : null)
  const [view, setView] = useState('catalog') // catalog | checkout | done
  const [result, setResult] = useState(null)

  useEffect(() => {
    api.get('/pharmacies').then(setPharmacies).catch((e) => setError(e.message))
    /* Optional: the "Most ordered" row just stays hidden if this is missing
       (an API that predates it) or fails. */
    api
      .get('/products/most-ordered?limit=8')
      .then((rows) => setMostOrdered(Array.isArray(rows) ? rows.map((r) => r.id) : []))
      .catch(() => {})
  }, [])

  /* Stock is per branch, so the catalog is refetched whenever the shopper
     switches branches — including when they follow an out-of-stock referral. */
  useEffect(() => {
    const query = branchId ? `?branch_id=${branchId}` : ''
    api.get(`/products${query}`).then(setProducts).catch((e) => setError(e.message))
  }, [branchId])

  /* A cart built at one branch can't be fulfilled at another. */
  const changeBranch = (id) => {
    if (id !== branchId) cart.clear()
    setBranchId(id)
  }

  const branch = useMemo(() => pharmacies.find((p) => p.id === branchId), [pharmacies, branchId])

  let shopContent
  if (view === 'done' && result) {
    shopContent = <Confirmation result={result} branch={branch} onNewOrder={() => { setResult(null); setView('catalog') }} />
  } else if (view === 'checkout') {
    shopContent = (
      <Checkout
        branch={branch}
        onBack={() => setView('catalog')}
        onDone={(r) => { setResult(r); setView('done') }}
      />
    )
  } else {
    shopContent = (
      <Catalog
        pharmacies={pharmacies}
        products={products}
        mostOrdered={mostOrdered}
        error={error}
        branchId={branchId}
        setBranchId={changeBranch}
        onCheckout={() => setView('checkout')}
      />
    )
  }

  const pages = [
    {
      id: 'shop',
      label: 'Order Medicines',
      scroll: true,
      content: shopContent,
    },
    {
      id: 'locations',
      label: 'Pharmacy Locations',
      content: (
        <div className="hp-section finder-section">
          <span className="section-eyebrow">Where to find us</span>
          <h2>Pharmacy Locations</h2>
          <p className="section-sub">
            Gamot partner pharmacies where PhilHealth members may avail of medicines. Find the closest one to you.
          </p>
          {pharmacies.length > 0 && <BranchFinder branches={pharmacies} orderPath="/pharmacy" />}
        </div>
      ),
    },
    { id: 'contact', label: 'Contact Us', content: <FooterPage />, scroll: true },
  ]

  return <Pager pages={pages} />
}
