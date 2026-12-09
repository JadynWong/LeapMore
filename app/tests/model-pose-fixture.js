// Test double for the 3D SDK. Records calls without rendering or shipping any model assets.
window.newInit = () => {
  const methods = ['handleLFDoor', 'handleRFDoor', 'handleLRDoor', 'handleRRDoor', 'handleBonnet', 'handleTrunk',
    'handleDoorLFWindow', 'handleDoorRFWindow', 'handleDoorLRWindow', 'handleDoorRRWindow', 'handleVehicleMove'];
  window.car = Object.fromEntries(methods.map(method => [method, (...args) => {
    parent.postMessage({ t: 'fixture-pose', method, args }, window.viewerParentOrigin);
  }]));
  window.viewer = { controls: { enabled: true }, setRadius() {} };
  window.onFirstFrame();
  window.onFullCarLoaded();
};
