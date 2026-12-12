import Pager from '../components/Pager.jsx'
import AskForm from '../components/AskForm.jsx'
import FooterPage from '../components/FooterPage.jsx'

/* "Ask us": questions and requests for the care desk. Book Now is only for
   booking; anything else a patient wants to ask comes here. */
export default function Ask() {
  const askPage = (
    <div className="hp-section ask-page">
      <span className="section-eyebrow">Ask us</span>
      <h2>Any concerns?</h2>
      <p className="section-sub">
        Ask about a clinic visit, Yakap, a medicine, or the nearest branch. The care desk reads every request
        and will get back to you by text, call or email.
      </p>
      <AskForm />
    </div>
  )

  return (
    <Pager
      pages={[
        { id: 'ask', label: 'Any concerns?', scroll: true, content: askPage },
        { id: 'contact', label: 'Contact', scroll: true, content: <FooterPage /> },
      ]}
    />
  )
}
