import { getStoredRoleId } from './localStorage';
import { ROLES } from '../constants/roles';
import { collectUserRoleIdCandidates, normalizeRoleId } from './groUserRoles';
import { ROUTE_PATHS } from '../../router/paths';

/**
 * Single source of truth for Master Module sidebar menus per role.
 * Role ids come from shared/constants/roles.js.
 *
 *   Role                                   | Master Module menus
 *   ---------------------------------------|-----------------------------------------------
 *   Port Manager 1, Port Operator 2,       | Every menu (except the role-only menus below)
 *   Super Admin 7, CEO 23                  |
 *   Transport Coordinator 19               | Dashboard; Transport Management (all submenus);
 *                                          | Invoice Management; Settings > My Accounts, Logout
 *   Chandling Driver 40                    | Dashboard, Delivery Management, Settings
 *   Inhouse Driver 15                      | Dashboard, Trip Management, Settings
 *   Transport Company 16                   | Dashboard, Order/Invoice Management, Settings
 *   MWP Supervisor 8                       | Dashboard, MWP Management, Settings
 *   Every other role                       | None
 *
 * Menu and submenu names must match the `menu` labels in structure/SideNav.
 * `true` shows the whole menu; an array shows only those submenus.
 */

/** Roles that see every Master Module menu. */
export const MASTER_FULL_ACCESS_ROLE_IDS = new Set([
  ROLES.PORT_MANAGER,
  ROLES.PORT_OPERATOR,
  ROLES.SUPER_ADMIN,
  ROLES.CEO,
]);

/** Roles limited to specific Master Module menus. */
export const ROLE_MASTER_MENUS = {
  [ROLES.MWP_SUPERVISOR]: {
    Dashboard: true,
    'MWP Management': true,
    Settings: ['My Accounts', 'Logout'],
  },
  [ROLES.TRANSPORT_COORDINATOR]: {
    Dashboard: true,
    'Transport Management': true,
    'Invoice Management': true,
    Settings: ['My Accounts', 'Logout'],
  },
  [ROLES.INHOUSE_DRIVER]: {
    Dashboard: true,
    'Trip Management': true,
    Settings: ['My Accounts', 'Logout'],
  },
  [ROLES.CHANDLING_DRIVER]: {
    Dashboard: true,
    'Delivery Management': true,
    Settings: ['My Accounts', 'Logout'],
  },
  [ROLES.TRANSPORT_COMPANY]: {
    Dashboard: true,
    'Order Management': true,
    'Invoice Management': true,
    Settings: ['My Accounts', 'Logout'],
  },
};

/** Menus that exist only for roles that list them above — hidden from full-access roles too. */
const ROLE_ONLY_MASTER_MENUS = new Set(['Delivery Management', 'Trip Management', 'Order Management', 'Invoice Management']);

/**
 * Routes behind each master menu that limited roles may open — keep in sync with SideNav.
 * A menu maps to a path list, or to { submenu: path } when submenus can be granted individually.
 */
const MASTER_MENU_PATHS = {
  Dashboard: [ROUTE_PATHS.DASHBOARD],
  'Transport Management': {
    'Driver Management': '/driver-management',
    'Vehicle Management': '/vehicle-management',
    'Driver Vehicle Mapping': '/driver-vehicle-mapping',
    'Transport Company': '/transport-company',
    'Rules & audit': '/rules-audit',
    'Driver Transport History': '/driver-transport-history',
  },
  'MWP Management': [ROUTE_PATHS.MWP_MANAGEMENT],
  'Delivery Management': ['/delivery-management'],
  'Trip Management': ['/trip-management'],
  'Order Management': ['/order-management'],
  'Invoice Management': ['/invoice-management'],
};

function getUserRoleIds(user) {
  const candidates = collectUserRoleIdCandidates(user);
  const storedRole = normalizeRoleId(getStoredRoleId());
  if (storedRole) candidates.push(storedRole);
  return candidates;
}

/** True for Port Manager, Port Operator, Super Admin and CEO. */
export function hasFullMasterMenuAccess(user) {
  return getUserRoleIds(user).some((id) => MASTER_FULL_ACCESS_ROLE_IDS.has(String(id)));
}

function getAllowedMenus(user) {
  const roleId = getUserRoleIds(user).find((id) => ROLE_MASTER_MENUS[id]);
  return roleId ? ROLE_MASTER_MENUS[roleId] : null;
}

/** True when a limited role is granted the menu by its own config, whatever the backend permissions say. */
export function isMenuGrantedByRole(user, menuName) {
  return Boolean(getAllowedMenus(user)?.[menuName]);
}

/** True when the user's role has a limited Master Module menu config. */
export function hasMasterModuleAccess(user) {
  return getAllowedMenus(user) !== null;
}

/** True when the menu should render in the Master Module sidebar. */
export function isMasterMenuAllowed(user, menuName) {
  if (hasFullMasterMenuAccess(user)) return !ROLE_ONLY_MASTER_MENUS.has(menuName);
  const allowedMenus = getAllowedMenus(user);
  return Boolean(allowedMenus?.[menuName]);
}

/** Submenus of `menuName` the role may see; unchanged when the role/menu isn't limited. */
export function filterMasterSubMenus(user, menuName, subMenus) {
  if (hasFullMasterMenuAccess(user)) return subMenus;
  const allowedSubMenus = getAllowedMenus(user)?.[menuName];
  if (!Array.isArray(allowedSubMenus) || !subMenus) return subMenus;
  return subMenus.filter((subMenu) => allowedSubMenus.includes(subMenu.menu));
}

/** Paths a limited role may open for one of its configured menus. */
function getAllowedMenuPaths(menuName, allowed) {
  const paths = MASTER_MENU_PATHS[menuName];
  if (!paths) return [];
  if (Array.isArray(paths)) return paths;
  const subMenuNames = Array.isArray(allowed) ? allowed : Object.keys(paths);
  return subMenuNames.map((name) => paths[name]).filter(Boolean);
}

/** True when the path belongs to one of the limited role's configured master menus/submenus. */
export function isMasterMenuPathAllowed(user, pathname) {
  const allowedMenus = getAllowedMenus(user);
  if (!allowedMenus || !pathname) return false;
  return Object.entries(allowedMenus).some(([menuName, allowed]) =>
    getAllowedMenuPaths(menuName, allowed).some(
      (path) => pathname === path || pathname.startsWith(`${path}/`)
    )
  );
}
