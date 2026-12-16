import { createApp } from 'vue';
import 'bootstrap/dist/css/bootstrap.min.css';
import './styles.css';
import App from './App.vue';
import { createAppRouter } from './router.js';

createApp(App)
  .use(createAppRouter())
  .mount('#app');
