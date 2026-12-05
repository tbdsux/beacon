<template>
  <nav>
    <RouterLink to="/">Home</RouterLink> ·
    <RouterLink to="/pricing">Pricing</RouterLink> ·
    <RouterLink to="/pricing?plan=pro">Pricing (pro)</RouterLink>
  </nav>
  <RouterView />
</template>
