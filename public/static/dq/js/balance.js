/* tools/tune.cjs が自動プレイで決めた調整値。手で書き換えず、tune.cjs を回し直すこと */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DQ_BALANCE = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  return {
    TUNE: {"expPerCh":33.35,"mid":[{"hp":145,"atk":54},{"hp":389,"atk":130},{"hp":750,"atk":231},{"hp":1301,"atk":379}],"maou":{"hp":2507,"atk":892},"god":{"hp":5093,"atk":1121},"exHp":0.5,"legendTotal":2100,"sTop":231,"allroundMin":209,"oneskillRatio":1.4,"dualMin":249,"grayShare":0.41,"lateRatio":1.5,"rainbowMin":7,"goldMin":19},
    PCT: [[0,705],[0.01,897],[0.02,934],[0.05,996],[0.1,1059],[0.2,1146],[0.3,1217],[0.4,1282],[0.5,1348],[0.6,1415],[0.7,1495],[0.8,1607],[0.85,1695],[0.9,1822],[0.93,1922],[0.95,2000],[0.97,2102],[0.98,2170],[0.99,2276],[0.995,2378],[0.998,2484],[0.999,2564],[0.9995,2631],[0.9999,2817],[1,3099]],
    TITLE_RATE: {"true":0.929,"abyss":8.892,"legend":3.038,"slayer":19.955,"unbeaten":12.37,"thinice":5.63,"near":7.725,"fallen":32.529,"rescued":16.537,"halfway":44.889,"home":30.979,"s_hp":4.923,"s_atk":8.158,"s_def":4.033,"s_mag":2.72,"s_int":1.616,"s_spd":4.482,"s_cha":2.252,"s_luk":2.695,"allround":5.189,"oneskill":15.785,"magicsword":3.066,"paladin":4.217,"rainbow3":6.899,"gold8":10.809,"rushmax":16.548,"bloom":6.123,"freeze":4.683,"grayroad":7.117,"latebloom":10.461,"talent6":1.922,"talent1win":2.879,"c_win":7.681,"bonds":14.489,"solo":1.521,"dragon":6.515,"holysword":9.031,"hinoki":0.154,"treasure":2.094,"w_childhood":1.366,"w_princess":2.398,"w_demon":1.282,"thorn":17.572,"steady":17.484}
  };
});
