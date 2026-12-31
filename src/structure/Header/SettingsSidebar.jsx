import { useContext, useState } from 'react';
import { FiChevronDown, FiLayers, FiSliders } from 'react-icons/fi';
import { SettingsNavContext } from './settingsNavContext';
import './SettingsSidebar.scss';

function SettingsSidebar() {
  const nav = useContext(SettingsNavContext);
  const [isCardOpen, setIsCardOpen] = useState(true);

  if (!nav) return null;
  const { active, items, onSelect } = nav;

  return (
    <nav className="settings-sidebar" aria-label="Account administration">
      <div className="settings-sidebar-title">Account administration</div>
      <button
        type="button"
        className={`settings-sidebar-item ${active === 'business rules' ? 'is-active' : ''}`}
        aria-current={active === 'business rules' ? 'page' : undefined}
        onClick={() => onSelect({ modal: 'business rules' })}
      >
        <span className="settings-sidebar-icon"><FiSliders /></span>
        Business rules
      </button>
      <button
        type="button"
        className="settings-sidebar-item"
        aria-expanded={isCardOpen}
        onClick={() => setIsCardOpen((open) => !open)}
      >
        <span className="settings-sidebar-icon"><FiLayers /></span>
        Card management
        <FiChevronDown className={`settings-sidebar-chevron ${isCardOpen ? 'is-open' : ''}`} />
      </button>
      {isCardOpen && items.map(({ label, modal }) => (
        <button
          type="button"
          key={modal}
          className={`settings-sidebar-item settings-sidebar-subitem ${active === modal ? 'is-active' : ''}`}
          aria-current={active === modal ? 'page' : undefined}
          onClick={() => onSelect({ modal })}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}

export default SettingsSidebar;
