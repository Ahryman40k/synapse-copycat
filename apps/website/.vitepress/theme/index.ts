import type { Theme } from 'vitepress';
import Desk from './Desk.vue';
import Layout from './Layout.vue';
import Shot from './Shot.vue';
import './style.css';

export default {
	Layout,
	enhanceApp({ app }) {
		app.component('Desk', Desk);
		app.component('Shot', Shot);
	},
} satisfies Theme;
