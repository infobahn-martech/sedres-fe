import { Link, useLocation } from 'react-router-dom';
import PropTypes from 'prop-types';
import { ArrowDownIcon } from '../icons';

const DefaultMenu = ({ menu, subMenus, to, icon, isOpen, toggleCollapse, onSubmenuClick }) => {
  const { pathname, search } = useLocation();
  // Sub menus that differ only by ?tab= need the query compared too.
  const isSubMenuActive = (to, isDefaultTab) => {
    const [path, query] = (to ?? '').split('?');
    if (path !== pathname) return false;
    if (!query) return true;
    const tab = new URLSearchParams(search).get('tab');
    return tab ? tab === new URLSearchParams(query).get('tab') : Boolean(isDefaultTab);
  };
  return !subMenus ? (
    <li className="menu-link">
      <Link to={to ?? '# '} className={`link ${pathname === to && 'active'}`}>
        <span className="ico">
          <img src={icon} alt="" />
        </span>
        <span className="txt">{menu}</span>
      </Link>
    </li>
  ) : (
    <li className="menu-link">
      <a
        onClick={(e) => {
          e.preventDefault();
          toggleCollapse(menu);
        }}
        className={isOpen ? 'link submenu' : 'link submenu collapsed'}
        href="# "
        role="button"
      >
        <span className="ico">
          <img src={icon} alt="usr manage" />
        </span>
        <span className="txt">{menu}</span>
        <span className="ms-auto drp-icon">
          <div className="drp-ico">
            <ArrowDownIcon />
          </div>
        </span>
      </a>

      {subMenus
        ?.filter((e) => e.hasPermission === true)
        ?.map(({ menu: subMenu, to, isDefaultTab }) => {
          const handleClick = (e) => {
            if (onSubmenuClick) {
              const handled = onSubmenuClick(subMenu, to, e);
              if (handled) {
                e.preventDefault();
                return;
              }
            }
          };

          return (
            <div
              key={to ?? subMenu}
              className={`submenu_items ${!isOpen ? 'collapse' : 'show'}`}
            >
              <Link
                to={to}
                className={`link ${isSubMenuActive(to, isDefaultTab) && 'submenu_active'}`}
                onClick={handleClick}
              >
                <ul>
                  <li>{subMenu}</li>
                </ul>
              </Link>
            </div>
          );
        })}
    </li>
  );
};

DefaultMenu.propTypes = {
  menu: PropTypes.string,
  to: PropTypes.string,
  icon: PropTypes.func,
  subMenus: PropTypes.arrayOf(),
  isOpen: PropTypes.bool,
  toggleCollapse: PropTypes.func,
  onSubmenuClick: PropTypes.func,
};

export default DefaultMenu;
