/* データの器。すべてのデータファイルより先に読み込む。
   章を追加するときは js/data/chapters/ にファイルを作り、
   SSA_DATA.addChapter({...}) を呼び、index.html に <script> を1行足す。 */
(function () {
  'use strict';
  var D = (window.SSA_DATA = window.SSA_DATA || {});
  D.chapters = D.chapters || [];
  D.glossary = D.glossary || [];
  D.glossaryCategories = D.glossaryCategories || [];
  D.finalTest = D.finalTest || null;
  D.sim = D.sim || null;
  D.addChapter = function (ch) {
    D.chapters.push(ch);
    D.chapters.sort(function (a, b) { return a.order - b.order; });
  };
})();
