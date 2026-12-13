import { Link, useLocation } from 'react-router-dom'
import { STATIC_MODE } from '../config.js'
import { PhoneIcon, MailIcon, FacebookIcon, ChatIcon } from './Icons.jsx'

/* Contact strip used as the last section of every public page. The request
   form lives on its own page (/ask) so Book Now stays only for booking. */
export default function FooterPage() {
  const { pathname } = useLocation()
  const onAskPage = pathname === '/ask'
  const onTrackPage = pathname === '/track'

  return (
    <div className="fpage2">
      <div className="fpage2-contacts">
        <a href="tel:+639325688028" className="cm-card">
          <h3><PhoneIcon size={18} className="inline-icon" /> Call the care desk</h3>
          <p className="cm-value">0932 568 8028</p>
          <p className="cm-note">Best for same-day visits and urgent branch questions.</p>
        </a>

        <a href="mailto:info@lscarecircle.com.ph" className="cm-card">
          <h3><MailIcon size={18} className="inline-icon" /> Email support</h3>
          <p className="cm-value">info@lscarecircle.com.ph</p>
          <p className="cm-note">Use this for documents, partnerships, and longer requests.</p>
        </a>

        <a
          href="https://www.facebook.com/LifeSaverServicesPH"
          target="_blank"
          rel="noopener noreferrer"
          className="cm-card"
        >
          <h3><FacebookIcon size={18} className="inline-icon" /> Facebook updates</h3>
          <p className="cm-value">Life Saver Services PH</p>
          <p className="cm-note">Message the team and follow announcements from branches.</p>
        </a>

        <div className="cm-card cm-hours">
          <span className="cm-eyebrow">Clinic hours</span>
          <h3 className="cm-hours-title">Monday to Saturday</h3>
          <p>8:00 AM to 5:00 PM. Availability may vary by branch and service.</p>
        </div>
      </div>

      {!STATIC_MODE && !onAskPage && (
        <div className="cm-ask-banner">
          <div>
            <span className="cm-eyebrow">Any concerns?</span>
            <h3>Questions about a visit, a medicine or a branch? Send us a request and the care desk will get back to you.</h3>
          </div>
          <Link to="/ask" className="btn btn-primary">
            <ChatIcon size={18} /> Ask us
          </Link>
        </div>
      )}

      {!STATIC_MODE && !onTrackPage && (
        <div className="cm-track-banner">
          <div>
            <span className="cm-eyebrow">Need order status?</span>
            <h3>Track a booking or pharmacy request without calling the branch.</h3>
          </div>
          <Link to="/track" className="btn btn-light">Go to tracking</Link>
        </div>
      )}

      <p className="fpage-note">
        © 2026 Life Saver · Yakap: PhilHealth-accredited Primary Care Facility · Gamot: pharmacy where PhilHealth
        members may avail of medicines
        {!STATIC_MODE && (
          <>
            {' '}· <Link to="/admin">Staff login</Link>
          </>
        )}
      </p>
    </div>
  )
}