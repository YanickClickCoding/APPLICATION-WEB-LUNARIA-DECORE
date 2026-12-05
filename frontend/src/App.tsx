import { Routes, Route } from 'react-router-dom'
import { Suspense, useEffect } from 'react'
import { lazyWithRetry as lazy } from '@/utils/lazyWithRetry'
import { useAuthStore } from '@/stores/useAuthStore'
import { useCartStore } from '@/stores/useCartStore'
import PublicLayout from '@/components/layout/PublicLayout'
import ClientLayout from '@/components/layout/ClientLayout'
import AdminLayout from '@/components/layout/AdminLayout'
import ProtectedRoute from '@/components/layout/ProtectedRoute'
import ShopRoute from '@/components/layout/ShopRoute'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import ToastContainer from '@/components/ui/ToastContainer'
import ChatListener from '@/components/chat/ChatListener'
import PullToRefresh from '@/components/ui/PullToRefresh'
import RoleSwitcher from '@/components/layout/RoleSwitcher'
import TwoFactorReminder from '@/components/layout/TwoFactorReminder'
import ScrollToTop from '@/components/layout/ScrollToTop'

// ─── Public pages ───────────────────────────────────────────────
const HomePage       = lazy(() => import('@/pages/public/HomePage'))
const CataloguePage  = lazy(() => import('@/pages/public/CataloguePage'))
const ProductPage    = lazy(() => import('@/pages/public/ProductPage'))
const ServicesPage   = lazy(() => import('@/pages/public/ServicesPage'))
const ServicePage    = lazy(() => import('@/pages/public/ServicePage'))
const GaleriePage    = lazy(() => import('@/pages/public/GaleriePage'))
const AboutPage      = lazy(() => import('@/pages/public/AboutPage'))
const ContactPage    = lazy(() => import('@/pages/public/ContactPage'))
const FaqPage        = lazy(() => import('@/pages/public/FaqPage'))
const LegalPage      = lazy(() => import('@/pages/public/LegalPage'))
const BlogPage       = lazy(() => import('@/pages/public/BlogPage'))
const BlogPostPage   = lazy(() => import('@/pages/public/BlogPostPage'))
const AuthPage       = lazy(() => import('@/pages/public/AuthPage'))
const ForgotPasswordPage = lazy(() => import('@/pages/public/ForgotPasswordPage'))

// ─── Client pages ───────────────────────────────────────────────
const CartPage       = lazy(() => import('@/pages/client/CartPage'))
const CheckoutPage   = lazy(() => import('@/pages/client/CheckoutPage'))
const PaymentPage    = lazy(() => import('@/pages/client/PaymentPage'))
const AccountPage    = lazy(() => import('@/pages/client/AccountPage'))
const OrdersPage     = lazy(() => import('@/pages/client/OrdersPage'))
const OrderDetailPage = lazy(() => import('@/pages/client/OrderDetailPage'))
const PlanningPage   = lazy(() => import('@/pages/client/PlanningPage'))
const PlanningDetailPage = lazy(() => import('@/pages/client/PlanningDetailPage'))
const MessagesPage   = lazy(() => import('@/pages/client/MessagesPage'))
const FavoritesPage  = lazy(() => import('@/pages/client/FavoritesPage'))

// ─── Admin pages ────────────────────────────────────────────────
const AdminDashboard  = lazy(() => import('@/pages/admin/AdminDashboard'))
const AdminProducts   = lazy(() => import('@/pages/admin/AdminProducts'))
const AdminCategories = lazy(() => import('@/pages/admin/AdminCategories'))
const AdminStock      = lazy(() => import('@/pages/admin/AdminStock'))
const AdminSuppliers  = lazy(() => import('@/pages/admin/AdminSuppliers'))
const AdminProfile    = lazy(() => import('@/pages/admin/AdminProfile'))
const AdminServices   = lazy(() => import('@/pages/admin/AdminServices'))
const AdminOrders     = lazy(() => import('@/pages/admin/AdminOrders'))
const AdminPlanning   = lazy(() => import('@/pages/admin/AdminPlanning'))
const AdminDelivery   = lazy(() => import('@/pages/admin/AdminDelivery'))
const AdminDeliveryZones = lazy(() => import('@/pages/admin/AdminDeliveryZones'))
const AdminPayments   = lazy(() => import('@/pages/admin/AdminPayments'))
// QR d'encaissement espèces — DÉSACTIVÉ (à réactiver plus tard).
// const AdminCashConfirm = lazy(() => import('@/pages/admin/AdminCashConfirm'))
const AdminMessages   = lazy(() => import('@/pages/admin/AdminMessages'))
const AdminUsers      = lazy(() => import('@/pages/admin/AdminUsers'))
const AdminReviews    = lazy(() => import('@/pages/admin/AdminReviews'))
const AdminPromos     = lazy(() => import('@/pages/admin/AdminPromos'))
const AdminBilling    = lazy(() => import('@/pages/admin/AdminBilling'))
const AdminBlog       = lazy(() => import('@/pages/admin/AdminBlog'))

// ─── Profil & 404 ───────────────────────────────────────────────
const ProfilePage     = lazy(() => import('@/pages/client/ProfilePage'))
const NotFoundPage    = lazy(() => import('@/pages/public/NotFoundPage'))

export default function App() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const refreshUser = useAuthStore((s) => s.refreshUser)
  const hydrateCart = useCartStore((s) => s.hydrateFromServer)

  // Au démarrage, si un compte est déjà connecté (token persisté), on recharge
  // depuis le backend (source de vérité) : le panier ET le profil (avatar, nom…),
  // car ils peuvent avoir changé sur un autre appareil depuis la dernière visite.
  useEffect(() => {
    if (isAuthenticated) {
      hydrateCart()
      refreshUser()
    }
  }, [isAuthenticated, hydrateCart, refreshUser])

  // Re-synchronise le profil quand l'utilisateur revient sur l'onglet (ex. après
  // avoir changé sa photo sur un autre appareil), sans avoir à recharger la page.
  useEffect(() => {
    if (!isAuthenticated) return
    const onVisible = () => { if (document.visibilityState === 'visible') refreshUser() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [isAuthenticated, refreshUser])

  return (
    <>
    <ScrollToTop />
    <ToastContainer />
    <ChatListener />
    <PullToRefresh />
    <RoleSwitcher />
    <TwoFactorReminder />
    <Suspense fallback={<LoadingSpinner fullScreen />}>
      <Routes>
        {/* ── Public ───────────────────────────────────── */}
        <Route element={<PublicLayout />}>
          <Route path="/"               element={<HomePage />} />
          <Route path="/catalogue"      element={<CataloguePage />} />
          <Route path="/produit/:slug"  element={<ProductPage />} />
          <Route path="/services"       element={<ServicesPage />} />
          <Route path="/service/:slug"  element={<ServicePage />} />
          <Route path="/galerie"        element={<GaleriePage />} />
          <Route path="/a-propos"       element={<AboutPage />} />
          <Route path="/contact"        element={<ContactPage />} />
          <Route path="/faq"            element={<FaqPage />} />
          <Route path="/mentions-legales" element={<LegalPage doc="mentions" />} />
          <Route path="/confidentialite"  element={<LegalPage doc="confidentialite" />} />
          <Route path="/cgv"              element={<LegalPage doc="cgv" />} />
          <Route path="/blog"           element={<BlogPage />} />
          <Route path="/blog/:slug"     element={<BlogPostPage />} />
          <Route path="/connexion"      element={<AuthPage initialMode="login" />} />
          <Route path="/inscription"    element={<AuthPage initialMode="signup" />} />
          <Route path="/mot-de-passe-oublie" element={<ForgotPasswordPage />} />
        </Route>

        {/* ── Panier + commande : ouverts SANS compte (commande invitée : le
            compte invité est créé à la validation). Admin → /admin. ── */}
        <Route element={<ShopRoute />}>
          <Route element={<ClientLayout />}>
            <Route path="/panier"                     element={<CartPage />} />
            <Route path="/commande"                   element={<CheckoutPage />} />
          </Route>
        </Route>

        {/* ── Paiement + favoris : session requise (un invité en a une dès sa
            commande). L'admin est redirigé vers /admin. ── */}
        <Route element={<ProtectedRoute role="CLIENT" clientOnly />}>
          <Route element={<ClientLayout />}>
            <Route path="/paiement/:paymentId"        element={<PaymentPage />} />
            <Route path="/compte/favoris"             element={<FavoritesPage />} />
          </Route>
        </Route>

        {/* ── Compte : strictement client (mes commandes, mes événements,
            messages perso…). L'admin qui y arrive est renvoyé vers /admin :
            cet espace ne le concerne pas — il a son back-office. ── */}
        <Route element={<ProtectedRoute role="CLIENT" clientOnly />}>
          <Route element={<ClientLayout />}>
            <Route path="/compte"                     element={<AccountPage />} />
            <Route path="/compte/commandes"           element={<OrdersPage />} />
            <Route path="/compte/commandes/:id"       element={<OrderDetailPage />} />
            <Route path="/compte/planification"       element={<PlanningPage />} />
            <Route path="/compte/planification/:id"   element={<PlanningDetailPage />} />
            <Route path="/compte/messages"            element={<MessagesPage />} />
            <Route path="/compte/parametres"          element={<ProfilePage />} />
          </Route>
        </Route>

        {/* ── Admin (protégé) ──────────────────────────── */}
        <Route element={<ProtectedRoute role="ADMIN" />}>
          <Route element={<AdminLayout />}>
            <Route path="/admin"                element={<AdminDashboard />} />
            <Route path="/admin/produits"       element={<AdminProducts />} />
            <Route path="/admin/categories"     element={<AdminCategories />} />
            <Route path="/admin/stock"          element={<AdminStock />} />
            <Route path="/admin/fournisseurs"   element={<AdminSuppliers />} />
            <Route path="/admin/profil"         element={<AdminProfile />} />
            <Route path="/admin/services"       element={<AdminServices />} />
            <Route path="/admin/commandes"      element={<AdminOrders />} />
            <Route path="/admin/commandes/:id"  element={<AdminOrders />} />
            <Route path="/admin/planification"      element={<AdminPlanning />} />
            <Route path="/admin/planification/:id"  element={<AdminPlanning />} />
            <Route path="/admin/livraisons"     element={<AdminDelivery />} />
            <Route path="/admin/zones-livraison" element={<AdminDeliveryZones />} />
            <Route path="/admin/paiements"      element={<AdminPayments />} />
            {/* QR d'encaissement espèces — DÉSACTIVÉ (à réactiver plus tard) :
            <Route path="/admin/encaisser/:token" element={<AdminCashConfirm />} /> */}
            <Route path="/admin/messages"       element={<AdminMessages />} />
            <Route path="/admin/clients"        element={<AdminUsers />} />
            <Route path="/admin/avis"           element={<AdminReviews />} />
            <Route path="/admin/promotions"     element={<AdminPromos />} />
            <Route path="/admin/facturation"    element={<AdminBilling />} />
            <Route path="/admin/blog"           element={<AdminBlog />} />
          </Route>
        </Route>

        {/* ── 404 ──────────────────────────────────────── */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
    </>
  )
}
