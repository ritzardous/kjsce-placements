/** One footer for the public site and every signed-in workspace. */
export function ProductFooter({ publicView = false, showCredits = true }: { publicView?: boolean; showCredits?:boolean }) {
  return <footer className={`product-footer ${publicView ? 'lp-footer' : 'portal-footer'}`}>
    <div className="product-footer-inner">
      <span className="product-footer-brand"><span>placd</span>{' '}<span>×</span>{' '}<span>KJSCE</span></span>
      <nav className="product-footer-links" aria-label="Project"><a className="product-footer-about" href="#about">About this project</a><a className="product-footer-about" href="#support">Support us</a><a className="product-footer-about" href="mailto:hello@placd.xyz">hello@placd.xyz</a>{publicView && document.querySelector('meta[name="placement-directory"]') && <a className="product-footer-about" href="/placements/">Placement results by company</a>}</nav>
      <div className="product-footer-end">
        {showCredits && <span className="product-footer-credit">By <a href="https://github.com/ritzardous" target="_blank" rel="noopener noreferrer">Ritesh</a> &amp; <a href="https://github.com/Saksham-Varshney07" target="_blank" rel="noopener noreferrer">Saksham</a></span>}
        <div id="footer-actions" className="product-footer-actions" />
      </div>
    </div>
  </footer>;
}
